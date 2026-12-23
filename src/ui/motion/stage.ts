import type { EdgeId, GameEvent, PlayerId, PlayerView } from '../../engine/types.ts';
import { HUMAN, type GameController } from '../game/controller.ts';
import type { Speed } from '../game/settings.ts';
import type { Sound, SoundName } from '../sound/index.ts';
import {
  DICE_MS,
  READ_MS,
  STILL_DICE_MS,
  TUMBLE_MS,
  planScene,
  type PlannedFlight,
} from './scene.ts';
import { longestRoadEdges } from './trail.ts';

/** How long everything takes compared with the lengths in scene.ts. Zero means no waiting. */
export const PACE: Record<Speed, number> = { slow: 1.6, medium: 1.1, fast: 0.55, instant: 0 };

export interface Flight extends PlannedFlight {
  id: number;
}

/** One throw of the dice across the middle of the table. */
export interface Toss {
  id: number;
  player: PlayerId;
  dice: readonly [number, number];
}

export interface StageSnapshot {
  flights: readonly Flight[];
  /** Set until the dice are back in their corner. */
  toss: Toss | null;
  /**
   * The table as it was before a roll, until the dice have been read. Everything else on the
   * screen is drawn from this meanwhile, so that nothing gives away the number.
   */
  held: PlayerView | null;
  /** Meanwhile the log stops here. */
  eventsShown: number;
  /** The number whose hexes are lit. */
  highlight: number | null;
  /** The road that just earned Longest Road. */
  litRoad: readonly EdgeId[];
  /** Whose turn is being announced. */
  banner: { id: number; player: PlayerId } | null;
}

const STILL: StageSnapshot = {
  flights: [],
  toss: null,
  held: null,
  eventsShown: Infinity,
  highlight: null,
  litRoad: [],
  banner: null,
};

const BANNER_MS = 1300;
const HANDOFF_BANNER_MS = 1000;
const HIGHLIGHT_MS = 1900;
const LIT_ROAD_MS = 2600;
/** Pieces and the robber sound when they touch down, not when they leave the hand. */
const LANDING_MS = 230;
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
  gameWon: ['victory', 300],
};

/** Plays each move's scene: sound, dice, lit hexes, and everything that travels. */
export class Stage {
  private snapshot = STILL;
  private readonly watchers = new Set<() => void>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private nextId = 1;
  private readonly controller: GameController;
  private readonly sound: Sound;
  /** One of PACE, set by the owner. */
  pace = 1;
  /** Reduced motion: results are still shown for a while, but nothing travels. */
  still = false;

  constructor(controller: GameController, sound: Sound) {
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
    this.update(STILL);
  }

  /** Your own turn is announced at every speed; the others' only when there is time for it. */
  announce(player: PlayerId): void {
    const mine = player === HUMAN;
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
    this.update({ flights: this.snapshot.flights.filter((flight) => flight.id !== id) });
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
    if (pace === 0) return 0;

    const { flights, length } = planScene(events, before, after);
    if (flights.length && !still && !document.hidden)
      this.update({
        flights: [
          ...this.snapshot.flights,
          ...flights.map((flight) => ({ ...flight, id: this.nextId++ })),
        ],
      });
    const rolled = events.find((event) => event.type === 'rolled');
    if (rolled) this.throwDice(rolled.player, rolled.dice, before, known.length);
    const road = events.find((event) => event.type === 'longestRoadChanged');
    if (road && road.holder !== null && !still) {
      this.update({ litRoad: longestRoadEdges(after, road.holder) });
      this.later(LIT_ROAD_MS, () => this.update({ litRoad: [] }));
    }
    if (still) return rolled ? STILL_DICE_MS * pace : 0;
    return length * pace;
  }

  private throwDice(
    player: PlayerId,
    dice: readonly [number, number],
    held: PlayerView,
    eventsShown: number,
  ): void {
    const id = this.nextId++;
    this.update({ toss: { id, player, dice }, held, eventsShown, highlight: null });
    this.later(this.still ? STILL_DICE_MS : TUMBLE_MS + READ_MS, () =>
      this.update({ held: null, eventsShown: Infinity }),
    );
    const total = dice[0] + dice[1];
    const back = this.still ? STILL_DICE_MS : DICE_MS;
    this.later(back, () => this.update({ toss: null, highlight: total }));
    this.later(back + HIGHLIGHT_MS, () => {
      if (!this.snapshot.toss && this.snapshot.highlight === total)
        this.update({ highlight: null });
    });
  }
}
