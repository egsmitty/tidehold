import type { EdgeId, GameEvent, PlayerId, PlayerView } from '../../engine/types.ts';
import type { GameController } from '../game/controller.ts';
import type { Speed } from '../game/settings.ts';
import type { Sound, SoundName } from '../sound/index.ts';
import { DICE_MS, planScene, type PlannedFlight } from './scene.ts';
import { longestRoadEdges } from './trail.ts';

/** How long everything takes compared with normal speed. Zero means nothing moves. */
export const TEMPO: Record<Speed, number> = { slow: 1.35, normal: 1, fast: 0.45, instant: 0 };

export interface Flight extends PlannedFlight {
  id: number;
}

export interface StageSnapshot {
  flights: readonly Flight[];
  /** Counts throws, so that each one tumbles afresh. */
  throwId: number;
  /** Who is throwing; null once the dice have settled. */
  thrower: PlayerId | null;
  /** The number whose hexes are lit. */
  highlight: number | null;
  /** The road that just earned Longest Road. */
  litRoad: readonly EdgeId[];
  /** While dice tumble, only this many log events are shown: the rest would give away the roll. */
  eventsShown: number;
}

const STILL: StageSnapshot = {
  flights: [],
  throwId: 0,
  thrower: null,
  highlight: null,
  litRoad: [],
  eventsShown: Infinity,
};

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
  /** Set by the owner; zero for instant speed or reduced motion. */
  tempo = 1;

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
    return () => {
      stop();
      this.clear();
    };
  }

  /** Everything lands at once. */
  clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.update({ ...STILL, throwId: this.snapshot.throwId });
  }

  land(id: number): void {
    this.update({ flights: this.snapshot.flights.filter((flight) => flight.id !== id) });
  }

  private update(change: Partial<StageSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.watchers.forEach((watcher) => watcher());
  }

  private later(delay: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, delay * this.tempo);
    this.timers.add(timer);
  }

  /** Returns how long the next move should wait. */
  private play(events: readonly GameEvent[], after: PlayerView): number {
    const { tempo } = this;
    const { view: before, events: known } = this.controller.getSnapshot();
    const sounds = new Map(events.flatMap(({ type }) => (SOUNDS[type] ? [SOUNDS[type]] : [])));
    sounds.forEach((delay, name) =>
      delay * tempo === 0 ? this.sound.play(name) : this.later(delay, () => this.sound.play(name)),
    );
    const rolled = events.find((event) => event.type === 'rolled');
    if (tempo === 0) return 0;

    const { flights, length } = planScene(events, before, after);
    if (flights.length)
      this.update({
        flights: [
          ...this.snapshot.flights,
          ...flights.map((flight) => ({ ...flight, id: this.nextId++ })),
        ],
      });
    if (rolled) {
      this.update({
        throwId: this.snapshot.throwId + 1,
        thrower: rolled.player,
        highlight: null,
        eventsShown: known.length,
      });
      this.later(DICE_MS, () =>
        this.update({
          thrower: null,
          highlight: rolled.dice[0] + rolled.dice[1],
          eventsShown: Infinity,
        }),
      );
      const { throwId } = this.snapshot;
      this.later(DICE_MS + HIGHLIGHT_MS, () => {
        if (this.snapshot.throwId === throwId) this.update({ highlight: null });
      });
    }
    const road = events.find((event) => event.type === 'longestRoadChanged');
    if (road && road.holder !== null) {
      this.update({ litRoad: longestRoadEdges(after, road.holder) });
      this.later(LIT_ROAD_MS, () => this.update({ litRoad: [] }));
    }
    return length * tempo;
  }
}
