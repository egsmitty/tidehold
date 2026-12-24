import type { BotInput } from '../../bots/index.ts';
import {
  applyInPlace,
  checkAction,
  cloneState,
  getLegalActions,
  playersToAct,
} from '../../engine/index.ts';
import type { Action, GameEvent, GameState, PlayerId } from '../../engine/types.ts';
import { someStateFor } from '../../worker/legality.ts';
import {
  BREATH,
  HUMAN,
  PAUSE,
  PAUSE_SCALE,
  newTableId,
  type BotClient,
  type EmoteWatcher,
  type EventWatcher,
  type GameSnapshot,
  type GameTable,
} from '../game/controller.ts';
import type { EmoteId } from '../emotes/emotes.ts';
import type { GameSetup } from '../game/saves.ts';
import type { Speed } from '../game/settings.ts';
import type { Position, RoomInfo } from './protocol.ts';

/** What goes to the host. */
interface Outbox {
  send: (action: Action) => void;
  emote: (emote: EmoteId) => void;
}

type Step = Position & { events: GameEvent[] };

/** Falling this many moves behind the table means catching up at once. */
const MOST_BEHIND = 4;

const setupOf = ({ config, seats }: RoomInfo): GameSetup => ({
  config,
  seed: '',
  opponents: seats.flatMap((seat) => (seat.kind === 'bot' ? [seat.level] : [])),
});

const opponentsOf = ({ seats }: RoomInfo): GameSnapshot['opponents'] =>
  seats.map((seat, i) =>
    seat.kind === 'bot' && i !== HUMAN
      ? { level: seat.level, personality: seat.personality }
      : null,
  );

/**
 * One player's side of an online game. It looks to the screen just like a game against the
 * computer, but the moves come from the host, one at a time, each after the last has been shown.
 */
export class OnlineGame implements GameTable {
  readonly id = newTableId();
  readonly setup: GameSetup;
  private snapshot: GameSnapshot;
  private readonly queue: Step[] = [];
  private pumping = false;
  private disposed = false;
  private speed: Speed = 'medium';
  private busyUntil = 0;
  private endPause: (() => void) | null = null;
  private noTrades = false;
  /** Counts positions, to tell whether an answer still belongs to the one on the screen. */
  private moves = 0;
  private likely: GameState | null = null;
  private adviser: BotClient | null = null;
  private readonly watchers = new Set<() => void>();
  private readonly eventWatchers = new Set<EventWatcher>();
  private readonly emoteWatchers = new Set<EmoteWatcher>();
  private readonly out: Outbox;
  private readonly makeAdviser: () => BotClient;

  constructor(
    first: Step,
    room: RoomInfo,
    fresh: boolean,
    out: Outbox,
    makeAdviser: () => BotClient,
  ) {
    this.out = out;
    this.makeAdviser = makeAdviser;
    this.setup = setupOf(room);
    this.snapshot = {
      setup: this.setup,
      opponents: opponentsOf(room),
      ...this.positionOf(first),
      events: first.events,
      introOpen: fresh,
      lastMoves: room.seats.map(() => null),
      suggestion: null,
      tradeReasons: room.seats.map(() => null),
      problems: [],
      saveStatus: 'saved',
      online: room,
    };
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  };
  readonly getSnapshot = (): GameSnapshot => this.snapshot;

  onEvents(watcher: EventWatcher): () => void {
    this.eventWatchers.add(watcher);
    return () => this.eventWatchers.delete(watcher);
  }

  onEmote(watcher: EmoteWatcher): () => void {
    this.emoteWatchers.add(watcher);
    return () => this.emoteWatchers.delete(watcher);
  }

  emote(emote: EmoteId): void {
    this.out.emote(emote);
  }

  /** Someone at the table, you included, made a face. */
  emoted(player: PlayerId, emote: EmoteId): void {
    this.emoteWatchers.forEach((watcher) => watcher(player, emote));
  }

  /** The next move at the table. It is shown when its turn comes. */
  receive(step: Step): void {
    this.queue.push(step);
    void this.pump();
  }

  /** The whole game again, after a lost connection. */
  catchUp(step: Step): void {
    this.queue.length = 0;
    this.moves++;
    this.likely = null;
    this.update({ ...this.positionOf(step), events: step.events, suggestion: null });
    this.answerOffers();
  }

  setRoom(room: RoomInfo): void {
    this.update({ online: room, opponents: opponentsOf(room) });
  }

  /** The host turned a move down. */
  refused(message: string): void {
    this.update({ problems: [...this.snapshot.problems, message] });
  }

  begin(): void {
    this.update({ introOpen: false });
    void this.pump();
  }

  setSpeed(speed: Speed): void {
    const faster = PAUSE[speed] < PAUSE[this.speed];
    this.speed = speed;
    if (faster) this.skip();
  }

  setNoTrades(noTrades: boolean): void {
    this.noTrades = noTrades;
    this.answerOffers();
  }

  /** Nobody can stop the clock for a whole table. */
  setPaused(): void {}

  skip(): void {
    this.busyUntil = 0;
    this.endPause?.();
  }

  whyNot(action: Action): string | null {
    // What the others hold is only a guess here, so the host's own list goes first.
    const listed = JSON.stringify(action);
    if (this.snapshot.legal.some((legal) => JSON.stringify(legal) === listed)) return null;
    this.likely ??= someStateFor(this.snapshot.view);
    return checkAction(this.likely, action)?.message ?? null;
  }

  legalAfter(actions: readonly Action[]): readonly Action[] {
    const state = cloneState(someStateFor(this.snapshot.view));
    for (const action of actions) if (applyInPlace(state, action)) return [];
    return getLegalActions(state, HUMAN);
  }

  act(action: Action): string | null {
    const problem = this.whyNot(action);
    if (problem === null) this.out.send(action);
    return problem;
  }

  async suggest(): Promise<void> {
    const { view, events, legal, suggestion } = this.snapshot;
    if (suggestion !== null || !playersToAct(view.phase, view.activePlayer).includes(HUMAN)) return;
    const askedAt = this.moves;
    this.update({ suggestion: 'thinking' });
    this.adviser ??= this.makeAdviser();
    const input: Omit<BotInput, 'rng' | 'budget'> = {
      view,
      history: [...events],
      legal: [...legal],
      personality: 'balanced',
    };
    const answer = await this.adviser.decide('advisor', input, `online/${askedAt}`);
    if (this.disposed || this.moves !== askedAt) return;
    const { action, explanation = [], alternatives = [], error } = answer;
    this.update({
      suggestion: error === undefined ? { action, explanation, alternatives } : 'failed',
    });
  }

  clearProblems(): void {
    this.update({ problems: [] });
  }

  exportReplay(): string {
    return JSON.stringify({
      note: 'Only the host has the whole game.',
      events: this.snapshot.events,
    });
  }

  bugReport(): string {
    const { view, events, problems } = this.snapshot;
    return JSON.stringify({ online: true, view, events, problems });
  }

  abandon(): void {
    this.dispose();
  }

  dispose(): void {
    this.disposed = true;
    this.skip();
    this.adviser?.dispose();
    this.watchers.clear();
    this.eventWatchers.clear();
    this.emoteWatchers.clear();
  }

  private positionOf({ view, legal }: Position) {
    const acting: PlayerId[] = playersToAct(view.phase, view.activePlayer);
    return {
      view,
      legal,
      yourMove: acting.includes(HUMAN) || legal.length > 0,
      waitingFor: acting.find((player) => player !== HUMAN) ?? null,
    };
  }

  private update(change: Partial<GameSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.watchers.forEach((watcher) => watcher());
  }

  private async pump(): Promise<void> {
    if (this.pumping || this.snapshot.introOpen) return;
    this.pumping = true;
    while (!this.disposed && this.queue.length > 0) {
      if (this.queue.length < MOST_BEHIND) await this.pause(this.busyUntil - performance.now());
      const step = this.queue.shift();
      if (step && !this.disposed) this.show(step);
    }
    this.pumping = false;
  }

  private show(step: Step): void {
    const position = this.positionOf(step);
    const waits = [...this.eventWatchers].map((watcher) => watcher(step.events, step.view) ?? 0);
    const scene = Math.max(0, ...waits);
    const rolled = step.events.some(({ type }) => type === 'rolled');
    const ended = step.events.some(({ type }) => type === 'turnStarted');
    // Bots are already paced by the host. This only keeps scenes from running into each other.
    const breath = scene > 0 && rolled && !ended ? PAUSE[this.speed] * BREATH : 0;
    this.busyUntil = performance.now() + scene + breath * (PAUSE_SCALE.endTurn ?? 1);
    this.moves++;
    this.likely = null;
    this.update({
      ...position,
      events: [...this.snapshot.events, ...step.events],
      suggestion: null,
    });
    this.answerOffers();
  }

  private answerOffers(): void {
    const { phase, activePlayer } = this.snapshot.view;
    if (!this.noTrades || phase.kind !== 'tradePending' || phase.offerer === HUMAN) return;
    if (playersToAct(phase, activePlayer).includes(HUMAN))
      this.out.send({ player: HUMAN, type: 'respondTrade', response: { kind: 'decline' } });
  }

  private pause(milliseconds: number): Promise<void> {
    if (milliseconds <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.endPause = null;
        resolve();
      };
      const timer = setTimeout(done, milliseconds);
      this.endPause = done;
    });
  }
}
