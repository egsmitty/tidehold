import {
  RESOURCES,
  type EdgeId,
  type GameEvent,
  type PlayerId,
  type PlayerView,
} from '../../engine/types.ts';
import { HUMAN, type GameTable } from '../game/controller.ts';
import type { Speed } from '../game/settings.ts';
import type { Sound, SoundName } from '../sound/index.ts';
import { CUT_MS, type Cut } from './cuts.ts';
import {
  DICE_MS,
  READ_MS,
  STILL_DICE_MS,
  TUMBLE_MS,
  planScene,
  viewSoFar,
  type PlannedFlight,
} from './scene.ts';
import { longestRoadEdges } from './trail.ts';

/** How long everything takes compared with the lengths in scene.ts. Zero means no waiting. */
export const PACE: Record<Speed, number> = { slow: 2.3, medium: 1.6, fast: 1.1, instant: 0 };

export interface Flight extends PlannedFlight {
  id: number;
  /** When its scene began. Drawing it may take a moment, which the animation then makes up for. */
  since: number;
  /** Set off by a roll, so nothing about it may show until the dice can be read. */
  rolled: boolean;
  /** Where the card you play was held up to read, which is gone by the time it moves. */
  origin?: { x: number; y: number; scale: number } | undefined;
}

/** How wide a card of your own is drawn while it flies; see .played-card.is-own. */
const OWN_CARD_WIDTH = 306;
const heldUp = (): Flight['origin'] => {
  const box = document.querySelector('.card-view .card-face')?.getBoundingClientRect();
  if (!box) return undefined;
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    scale: box.width / OWN_CARD_WIDTH,
  };
};

type Theft = Extract<GameEvent, { type: 'stole' }>;

/** One throw of the dice across the middle of the table. */
export interface Toss {
  id: number;
  player: PlayerId;
  dice: readonly [number, number];
}

export interface StageSnapshot {
  flights: readonly Flight[];
  /** Flights that have not set off yet, by id. What they carry still lies where it was. */
  waiting: ReadonlySet<number>;
  /** Set until the dice are back in their corner. */
  toss: Toss | null;
  /**
   * The table as it was before a roll, until the dice have been read. Everything else on the
   * screen is drawn from this meanwhile, so that nothing gives away the number.
   */
  held: PlayerView | null;
  /** The log stops here, until what comes next can be seen to happen. */
  eventsShown: number;
  /** The number whose hexes are lit. */
  highlight: number | null;
  /** The road that just earned Longest Road. */
  litRoad: readonly EdgeId[];
  /** Whose turn is being announced. */
  banner: { id: number; player: PlayerId } | null;
  /** A 7 lies on the table: the sea is dark and the robber stirs. */
  seven: boolean;
  /** The big moment that has the screen now. */
  cut: { id: number; cut: Cut } | null;
  /** The card that was just taken from you. */
  theft: Theft | null;
  /**
   * Only after a win on this stage: the last piece is still landing, then the winner's buildings
   * hop, and then the results may come.
   */
  victory: { winner: PlayerId; act: 'coming' | 'hopping' | 'over' } | null;
}

const STILL: StageSnapshot = {
  flights: [],
  waiting: new Set(),
  toss: null,
  held: null,
  eventsShown: Infinity,
  highlight: null,
  litRoad: [],
  banner: null,
  seven: false,
  cut: null,
  theft: null,
  victory: null,
};

/** The table as it should be drawn at this moment. */
export const tableSoFar = (
  view: PlayerView,
  { held, waiting, flights: all }: Pick<StageSnapshot, 'held' | 'waiting' | 'flights'>,
): PlayerView => {
  const flights = all
    .filter(({ rolled }) => !held || !rolled)
    .map((flight) => ({ ...flight, left: !waiting.has(flight.id) }));
  return viewSoFar(held ?? view, flights);
};

const BANNER_MS = 1300;
const HANDOFF_BANNER_MS = 1000;
const HIGHLIGHT_MS = 1900;
const LIT_ROAD_MS = 2600;
/** Long enough to read, whatever the speed. */
const THEFT_MS = 2000;
/** Pieces and the robber sound when they touch down, not when they leave the hand. */
const LANDING_MS = 230;
/** Between the sounds of two resources you are given. */
const YIELD_GAP_MS = 190;
const ROBBER_LANDING_MS = 640;

const SOUNDS: Partial<Record<GameEvent['type'], [SoundName, number]>> = {
  rolled: ['dice', 0],
  builtRoad: ['build', LANDING_MS],
  builtSettlement: ['build', LANDING_MS],
  builtCity: ['build', LANDING_MS + 330],
  traded: ['trade', 0],
  supplyTraded: ['trade', 0],
  robberMoved: ['robber', ROBBER_LANDING_MS],
  boughtDevCard: ['card', 260],
  playedDevCard: ['card', 0],
};

const CUT_SOUNDS: Partial<Record<Cut['kind'], SoundName>> = {
  heist: 'heist',
  seven: 'robber',
  knight: 'slash',
  monopoly: 'heist',
  award: 'start',
  city: 'thud',
  matchPoint: 'alarm',
};

/** Plays each move's scene: sound, dice, lit hexes, and everything that travels. */
export class Stage {
  private snapshot = STILL;
  private readonly watchers = new Set<() => void>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private nextId = 1;
  /** The move whose lines the log is telling. */
  private telling = 0;
  /** The throw on the table. */
  private throwing = 0;
  private readonly controller: GameTable;
  private readonly sound: Sound;
  /** One of PACE, set by the owner. */
  pace = 1;
  /** Reduced motion: results are still shown for a while, but nothing travels. */
  still = false;
  /** Whether big moments take the whole screen. */
  drama = false;

  constructor(controller: GameTable, sound: Sound) {
    this.controller = controller;
    this.sound = sound;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  };
  readonly getSnapshot = (): StageSnapshot => this.snapshot;

  /** Starts listening to the game. The returned function stops and clears the stage. */
  open(): () => void {
    const stop = this.controller.onEvents((events, after) => this.play(events, after));
    // Browsers freeze animations in a hidden tab, so nothing would land until it is shown again.
    const onHide = () => {
      if (document.hidden) this.clear();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onHide);
      this.clear();
    };
  }

  /** Everything lands at once. */
  clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    const { victory } = this.snapshot;
    this.update({ ...STILL, victory: victory && { ...victory, act: 'over' } });
  }

  /** Your own turn is announced at every speed; the others' only when there is time for it. */
  announce(player: PlayerId): void {
    const mine = player === HUMAN;
    if (mine) this.sound.play('turn');
    if (!mine && this.pace === 0) return;
    const id = this.nextId++;
    this.update({ banner: { id, player } });
    const length = mine
      ? BANNER_MS * Math.min(1.3, Math.max(0.8, this.pace))
      : HANDOFF_BANNER_MS * this.pace;
    this.after(length, () => {
      if (this.snapshot.banner?.id === id) this.dismissBanner();
    });
  }

  dismissBanner(): void {
    if (this.snapshot.banner) this.update({ banner: null });
  }

  land(id: number): void {
    this.setOff([id]);
    this.update({ flights: this.snapshot.flights.filter((flight) => flight.id !== id) });
  }

  private setOff(ids: readonly number[]): void {
    const waiting = new Set(this.snapshot.waiting);
    const gone = ids.filter((id) => waiting.delete(id));
    if (gone.length > 0) this.update({ waiting });
  }

  private update(change: Partial<StageSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.watchers.forEach((watcher) => watcher());
  }

  private after(milliseconds: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, milliseconds);
    this.timers.add(timer);
  }

  /** `delay` is at medium speed, like every length in scene.ts. */
  private later(delay: number, run: () => void): void {
    this.after(delay * this.pace, run);
  }

  /** Returns how long the next move should wait. */
  private play(events: readonly GameEvent[], after: PlayerView): number {
    const { pace, still } = this;
    const { view: before, events: known } = this.controller.getSnapshot();
    const sounds = new Map(events.flatMap(({ type }) => (SOUNDS[type] ? [SOUNDS[type]] : [])));
    const soundPace = still ? 0 : pace;
    sounds.forEach((delay, name) => {
      if (pace === 0 || still || delay === 0) this.sound.play(name, soundPace);
      else this.later(delay, () => this.sound.play(name, soundPace));
    });
    const handedOver =
      after.phase.kind !== 'gameOver' &&
      (after.activePlayer !== before.activePlayer ||
        events.some((event) => event.type === 'turnStarted'));
    if (handedOver) this.announce(after.activePlayer);
    const won = events.find((event) => event.type === 'gameWon');
    if (won && (pace === 0 || still)) {
      this.sound.play('victory', soundPace);
      this.update({ victory: { winner: won.winner, act: 'over' } });
    }
    if (pace === 0) return 0;

    const { flights, cuts, told, victory, length } = planScene(
      events,
      before,
      after,
      this.drama && !still && !document.hidden,
    );
    for (const { cut, start } of cuts) this.later(start, () => this.show(cut));
    const rolled = events.find((event) => event.type === 'rolled');
    if (flights.length && !still && !document.hidden)
      this.launch(
        flights.map((flight) => ({
          ...flight,
          id: this.nextId++,
          since: performance.now(),
          rolled: rolled !== undefined,
          origin: flight.path === 'shelve' ? heldUp() : undefined,
        })),
      );
    if (rolled) this.throwDice(rolled.player, rolled.dice, before);
    if (still) this.tell(known.length, rolled ? told.map(() => STILL_DICE_MS) : []);
    else this.tell(known.length, told);
    if (won && victory !== null && !still) this.celebrate(won.winner, victory, length);
    const yielded = events.findIndex((event) => event.type === 'produced');
    if (yielded >= 0 && !still) {
      const { gains } = events[yielded] as Extract<GameEvent, { type: 'produced' }>;
      RESOURCES.filter((resource) => gains[HUMAN]![resource] > 0).forEach((resource, i) =>
        this.later(told[yielded]! + i * YIELD_GAP_MS, () => this.sound.play(resource)),
      );
    }
    const theft = events.findIndex((event) => event.type === 'stole' && event.victim === HUMAN);
    if (theft >= 0) this.report(events[theft] as Theft, still ? 0 : told[theft]!);
    const road = events.find((event) => event.type === 'longestRoadChanged');
    if (road && road.holder !== null && !still) {
      this.update({ litRoad: longestRoadEdges(after, road.holder) });
      this.later(LIT_ROAD_MS, () => this.update({ litRoad: [] }));
    }
    if (still) return rolled ? STILL_DICE_MS * pace : 0;
    return length * pace;
  }

  private show(cut: Cut): void {
    const id = this.nextId++;
    const { cut: running } = this.snapshot;
    // The thud of a city never cuts off a moment that is still being told.
    if (cut.kind === 'city' && running) return;
    this.update({ cut: { id, cut } });
    const sound = CUT_SOUNDS[cut.kind];
    if (sound) this.sound.play(sound, this.pace);
    this.later(CUT_MS[cut.kind], () => {
      if (this.snapshot.cut?.id === id) this.update({ cut: null });
    });
  }

  private launch(flights: Flight[]): void {
    const waiting = new Set(this.snapshot.waiting);
    const starts = new Map<number, number[]>();
    for (const { id, start } of flights) {
      if (start === 0) continue;
      waiting.add(id);
      starts.set(start, [...(starts.get(start) ?? []), id]);
    }
    this.update({ flights: [...this.snapshot.flights, ...flights], waiting });
    starts.forEach((ids, start) => this.later(start, () => this.setOff(ids)));
  }

  /** Lets the log catch up line by line. `told` never decreases. */
  private tell(known: number, told: readonly number[]): void {
    const id = ++this.telling;
    const showUntil = (time: number) => {
      const count = told.filter((at) => at <= time).length;
      this.update({ eventsShown: count === told.length ? Infinity : known + count });
    };
    showUntil(0);
    for (const time of new Set(told))
      if (time > 0)
        this.later(time, () => {
          if (this.telling === id) showUntil(time);
        });
  }

  private report(theft: Theft, delay: number): void {
    this.later(delay, () => {
      this.update({ theft });
      this.after(THEFT_MS, () => {
        if (this.snapshot.theft === theft) this.update({ theft: null });
      });
    });
  }

  private celebrate(winner: PlayerId, start: number, end: number): void {
    this.update({ victory: { winner, act: 'coming' } });
    this.later(start, () => {
      this.sound.play('victory', this.pace);
      this.update({ victory: { winner, act: 'hopping' } });
    });
    this.later(end, () => this.update({ victory: { winner, act: 'over' } }));
  }

  private throwDice(player: PlayerId, dice: readonly [number, number], held: PlayerView): void {
    const id = this.nextId++;
    const total = dice[0] + dice[1];
    this.throwing = id;
    this.update({ toss: { id, player, dice }, held, highlight: null, seven: false });
    // A quick player can roll while the last dice still glide away. Those must not take the new
    // ones with them.
    const then = (delay: number, change: () => Partial<StageSnapshot>) =>
      this.later(delay, () => {
        if (this.throwing === id) this.update(change());
      });
    const ready = this.still ? STILL_DICE_MS : TUMBLE_MS + READ_MS;
    // The hexes light up as the dice leave, so that the cards can follow at once.
    then(ready, () => ({ held: null, highlight: total }));
    then(this.still ? STILL_DICE_MS : DICE_MS, () => ({ toss: null }));
    then(ready + HIGHLIGHT_MS, () => ({ highlight: null }));
    if (total !== 7 || this.still) return;
    // Not before the dice lie still: the sea must not know more than the player.
    then(TUMBLE_MS, () => ({ seven: true }));
    then(DICE_MS, () => ({ seven: false }));
  }
}
