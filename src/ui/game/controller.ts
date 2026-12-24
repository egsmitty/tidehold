import {
  TRADE_REASONS,
  type BotDecision,
  type BotInput,
  type Personality,
  type TradeReason,
} from '../../bots/index.ts';
import {
  applyAction,
  checkAction,
  createGame,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  playersToAct,
  seedToState,
} from '../../engine/index.ts';
import type { Action, GameEvent, GameState, PlayerId, PlayerView } from '../../engine/types.ts';
import type { createBotClient } from '../../worker/client.ts';
import type { RoomInfo } from '../online/protocol.ts';
import {
  PERSONALITY_ORDER,
  claimSave,
  forgetGame,
  saveGame,
  type GameSetup,
  type OpponentLevel,
  type RestoredGame,
  type SaveStatus,
} from './saves.ts';
import { freshEntropy } from './seeds.ts';
import type { Speed } from './settings.ts';

import { EMOTE_GAP_MS, type EmoteId } from '../emotes/emotes.ts';
import { answersTo, reactionsTo, type Face } from '../emotes/reactions.ts';

/** The person playing always sits in seat 0. */
export const HUMAN: PlayerId = 0;

export type BotClient = Pick<ReturnType<typeof createBotClient>, 'decide' | 'dispose'>;

export interface OpponentInfo {
  level: OpponentLevel;
  personality: Personality;
}

export interface BotMove {
  player: PlayerId;
  action: Action;
  explanation: NonNullable<BotDecision['explanation']>;
}

export interface Suggestion {
  action: Action;
  explanation: NonNullable<BotDecision['explanation']>;
  /** Other moves worth a look, best first. */
  alternatives: readonly Action[];
}

/**
 * Everything the screen may show. It is built only from what seat 0 is allowed to know, except
 * `lastMoves`, which study mode shows behind a spoiler label.
 */
export interface GameSnapshot {
  setup: GameSetup;
  /** Indexed by player; null for the person playing. */
  opponents: (OpponentInfo | null)[];
  view: PlayerView;
  events: readonly GameEvent[];
  /** The human's listed legal actions. */
  legal: readonly Action[];
  /** Whether the human can do something now, including closing their own open offer. */
  yourMove: boolean;
  /** The computer player now deciding or about to move. */
  waitingFor: PlayerId | null;
  /** True until the roll-off has been seen. */
  introOpen: boolean;
  /** Online, how many dice of the roll-off have been thrown. */
  thrown: number;
  lastMoves: readonly (BotMove | null)[];
  /** The coach's advice for this position, once asked for. */
  suggestion: Suggestion | 'thinking' | 'failed' | null;
  /**
   * Why each computer player made, answered or refused the trade now on the table, where known.
   * Only these fixed labels: the numbers behind them could give away a hand.
   */
  tradeReasons: readonly (TradeReason | null)[];
  /** Problems worth telling the player about; empty in a healthy game. */
  problems: readonly string[];
  /** Whether the last position is safe. */
  saveStatus: SaveStatus;
  /** The room this game is played in, or null against the computer. */
  online: RoomInfo | null;
  /** Online with a limit: whose time is running, and when it ends by `performance.now()`. */
  clock: { players: readonly PlayerId[]; endsAt: number } | null;
}

/** How long each computer move stays on screen at least before the next, in milliseconds. */
export const PAUSE: Record<Speed, number> = { slow: 4000, medium: 2500, fast: 1400, instant: 0 };
/** After a long scene there is still a moment to take in the result, as a share of the pause. */
export const BREATH = 0.5;

/** A played card takes longer to read. Answers and the end of a turn should not hold the game up. */
export const PAUSE_SCALE: Partial<Record<Action['type'], number>> = {
  playKnight: 1.4,
  playMonopoly: 1.6,
  playHarvest: 1.4,
  offerTrade: 1.3,
  respondTrade: 0.3,
  endTurn: 0.35,
  passMarket: 0.5,
};

/**
 * Hears each move's visible events just before the screen changes, with the view it changes to.
 * It may return how many milliseconds it needs to show them; computer players wait that long.
 */
export type EventWatcher = (events: GameEvent[], after: PlayerView) => number | void;

export type EmoteWatcher = (player: PlayerId, emote: EmoteId) => void;

let nextId = 1;
/** Tells one game from the next, so that React starts each with a clean screen. */
export const newTableId = (): number => nextId++;

/**
 * What the screens need from a game, whoever the others at the table are: GameController plays
 * against the computer, OnlineGame with people.
 */
export interface GameTable {
  readonly id: number;
  readonly setup: GameSetup;
  readonly subscribe: (watcher: () => void) => () => void;
  readonly getSnapshot: () => GameSnapshot;
  /** Reports new visible events once each, for sound and animation. */
  onEvents(watcher: EventWatcher): () => void;
  setSpeed(speed: Speed): void;
  /** Online: this player's throw in the roll-off. */
  throwDice(): void;
  /** Closes the roll-off and lets play begin. Also starts a resumed game. */
  begin(): void;
  /** While on, offers from others are turned down at once, also one already open. */
  setNoTrades(noTrades: boolean): void;
  /** Computer players hold still while paused. `by` names who asks, as several may. */
  setPaused(paused: boolean, by?: string): void;
  /** Cuts the current pause short. */
  skip(): void;
  /** Shows everyone at the table a face. */
  emote(emote: EmoteId): void;
  onEmote(watcher: EmoteWatcher): () => void;
  /** Why the human can't do this now, or null when they can. */
  whyNot(action: Action): string | null;
  /** What the human could do next if they made these moves first. Nothing is played. */
  legalAfter(actions: readonly Action[]): readonly Action[];
  /** Plays a human move. Returns the reason if it is refused. */
  act(action: Action): string | null;
  /** Asks a strong player what it would do here. The answer appears in the snapshot. */
  suggest(): Promise<void>;
  clearProblems(): void;
  exportReplay(): string;
  bugReport(): string;
  /** Gives the game up: it can't be resumed. */
  abandon(): void;
  dispose(): void;
}

export class GameController implements GameTable {
  readonly id = newTableId();
  private state: GameState;
  /** Full record, secrets included. Each player only ever gets getVisibleEvents of it. */
  private events: GameEvent[];
  private readonly actions: Action[];
  private snapshot: GameSnapshot;
  private readonly watchers = new Set<() => void>();
  private readonly eventWatchers = new Set<EventWatcher>();
  private readonly emoteWatchers = new Set<EmoteWatcher>();
  private emoted = -Infinity;
  private readonly comebacks = new Set<ReturnType<typeof setTimeout>>();
  private speed: Speed = 'medium';
  private endPause: (() => void) | null = null;
  /** Until then the last move is still being shown. */
  private busyUntil = 0;
  private running = false;
  private disposed = false;
  /** Everything that wants the computer players to hold still. */
  private readonly pausedBy = new Set<string>();
  private noTrades = false;
  private resume: (() => void) | null = null;
  /** Tells this game from one opened in another tab. */
  private readonly owner = crypto.randomUUID();

  readonly setup: GameSetup;
  private readonly client: BotClient;
  private readonly makeAdviser: () => BotClient;
  private adviser: BotClient | null = null;
  /** Shuffled the deck and decided the roll-off. The seed only decides the board. */
  private readonly entropy: number | undefined;

  /**
   * Suggestions come from an adviser of their own, so that one nobody waits for any more can't
   * hold up the computer players.
   */
  constructor(
    setup: GameSetup,
    client: BotClient,
    restored?: RestoredGame,
    makeAdviser: () => BotClient = () => client,
  ) {
    // Characters follow from the seed, unless this is a rematch against the same opponents.
    const shift = seedToState(setup.seed) % PERSONALITY_ORDER.length;
    const personalities =
      setup.personalities ??
      setup.opponents.map((_, i) => PERSONALITY_ORDER[(shift + i) % PERSONALITY_ORDER.length]!);
    this.setup = { ...setup, personalities };
    this.client = client;
    this.makeAdviser = makeAdviser;
    this.entropy = restored ? restored.saved.entropy : freshEntropy();
    const start = restored ?? createGame(setup.config, setup.seed, this.entropy);
    this.state = start.state;
    this.events = start.events;
    this.actions = restored ? [...restored.saved.actions] : [];

    const opponents = [
      null,
      ...setup.opponents.map((level, i) => ({
        level,
        personality: personalities[i]!,
      })),
    ];
    this.snapshot = {
      setup: this.setup,
      opponents,
      ...this.visiblePart(),
      waitingFor: null,
      introOpen: !restored?.saved.begun,
      thrown: 0,
      lastMoves: opponents.map(() => null),
      suggestion: null,
      tradeReasons: opponents.map(() => null),
      problems: [],
      saveStatus: 'saved',
      online: null,
      clock: null,
    };
    // Saved before the first move too, so that a reload keeps the roll-off or an imported game.
    claimSave(this.owner);
    this.snapshot.saveStatus = saveGame(this.savedGame(), this.owner);
  }

  // For React's useSyncExternalStore, so these are bound.
  readonly subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  };
  readonly getSnapshot = (): GameSnapshot => this.snapshot;

  /** Reports new visible events once each, for sound and animation. */
  onEvents(watcher: EventWatcher): () => void {
    this.eventWatchers.add(watcher);
    return () => this.eventWatchers.delete(watcher);
  }

  onEmote(watcher: EmoteWatcher): () => void {
    this.emoteWatchers.add(watcher);
    return () => this.emoteWatchers.delete(watcher);
  }

  emote(emote: EmoteId): void {
    const now = performance.now();
    if (now - this.emoted < EMOTE_GAP_MS) return;
    this.emoted = now;
    this.showEmote(HUMAN, emote);
    this.comeBack(answersTo(emote, this.snapshot.view.players.length));
  }

  private showEmote(player: PlayerId, emote: EmoteId): void {
    this.emoteWatchers.forEach((watcher) => watcher(player, emote));
  }

  /** The computer players have feelings too, or at least they show some. */
  private comeBack(faces: readonly Face[]): void {
    for (const { player, emote, after } of faces) {
      const timer = setTimeout(() => {
        this.comebacks.delete(timer);
        this.showEmote(player, emote);
      }, after);
      this.comebacks.add(timer);
    }
  }

  setSpeed(speed: Speed): void {
    // A higher speed takes effect at once rather than after a pause of the old length.
    const faster = PAUSE[speed] < PAUSE[this.speed];
    this.speed = speed;
    if (faster) this.skip();
  }

  /** Alone, the roll-off throws for everyone. */
  throwDice(): void {}

  /** Closes the roll-off and lets play begin. Also starts a resumed game. */
  begin(): void {
    this.update({ introOpen: false });
    if (this.actions.length === 0)
      this.update({ saveStatus: saveGame(this.savedGame(), this.owner) });
    void this.runBots();
  }

  /** While on, offers from computer players are turned down at once, also one already open. */
  setNoTrades(noTrades: boolean): void {
    this.noTrades = noTrades;
    if (this.declineOffer()) void this.runBots();
  }

  private declineOffer(): boolean {
    const { phase } = this.state;
    if (!this.noTrades || phase.kind !== 'tradePending' || phase.offerer === HUMAN) return false;
    if (!playersToAct(phase, this.state.activePlayer).includes(HUMAN)) return false;
    return (
      this.apply({ player: HUMAN, type: 'respondTrade', response: { kind: 'decline' } }) === null
    );
  }

  /** Computer players hold still while paused, for example behind an open menu. */
  setPaused(paused: boolean, by = 'menu'): void {
    if (paused) this.pausedBy.add(by);
    else this.pausedBy.delete(by);
    if (this.pausedBy.size === 0) this.resume?.();
  }

  /** Cuts the current pause short. */
  skip(): void {
    this.busyUntil = 0;
    this.endPause?.();
  }

  /** Why the human can't do this now, or null when they can. */
  whyNot(action: Action): string | null {
    return checkAction(this.state, action)?.message ?? null;
  }

  /** What the human could do next if they made these moves first. Nothing is played. */
  legalAfter(actions: readonly Action[]): readonly Action[] {
    let { state } = this;
    for (const action of actions) {
      const result = applyAction(state, action);
      if (!result.ok) return [];
      state = result.state;
    }
    return getLegalActions(state, HUMAN);
  }

  /** Plays a human move. Returns the engine's reason if it is refused. */
  act(action: Action): string | null {
    if (action.player !== HUMAN) return 'You can only move for yourself.';
    const problem = this.apply(action);
    if (problem === null) void this.runBots();
    return problem;
  }

  /** Asks a strong player what it would do here. The answer appears in the snapshot. */
  async suggest(): Promise<void> {
    if (!playersToAct(this.state.phase, this.state.activePlayer).includes(HUMAN)) return;
    if (this.snapshot.suggestion !== null) return;
    const askedAt = this.actions.length;
    this.update({ suggestion: 'thinking' });
    const { action, explanation, alternatives, error } = await this.ask(
      HUMAN,
      'advisor',
      'balanced',
      'suggest',
    );
    if (this.disposed || this.actions.length !== askedAt) return;
    // A fallback move is only there to keep a game going. It isn't advice.
    if (error !== undefined) {
      this.update({ suggestion: 'failed' });
      this.report(`No advice this time: ${error}`);
      return;
    }
    this.update({
      suggestion: { action, explanation: explanation ?? [], alternatives: alternatives ?? [] },
    });
  }

  clearProblems(): void {
    this.update({ problems: [] });
  }

  exportReplay(): string {
    return JSON.stringify(this.savedGame());
  }

  /** The replay plus anything that went wrong. It can be imported like any other replay. */
  bugReport(): string {
    return JSON.stringify({ ...this.savedGame(), problems: this.allProblems });
  }

  /** Gives the game up: it can't be resumed. */
  abandon(): void {
    this.dispose();
    forgetGame(this.owner);
  }

  dispose(): void {
    this.disposed = true;
    this.skip();
    this.resume?.();
    this.client.dispose();
    this.adviser?.dispose();
    this.watchers.clear();
    this.eventWatchers.clear();
    this.emoteWatchers.clear();
    this.comebacks.forEach(clearTimeout);
  }

  private readonly allProblems: string[] = [];

  private savedGame() {
    return {
      version: 1 as const,
      config: this.setup.config,
      seed: this.setup.seed,
      entropy: this.entropy,
      actions: this.actions,
      opponents: this.setup.opponents,
      personalities: this.setup.personalities,
      begun: !this.snapshot.introOpen,
    };
  }

  private visiblePart() {
    const { phase, activePlayer } = this.state;
    const legal = getLegalActions(this.state, HUMAN);
    return {
      view: getPlayerView(this.state, HUMAN),
      events: getVisibleEvents(this.events, HUMAN),
      legal,
      // Discards are not listed as legal actions, hence the first half.
      yourMove: playersToAct(phase, activePlayer).includes(HUMAN) || legal.length > 0,
    };
  }

  private update(change: Partial<GameSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.watchers.forEach((watcher) => watcher());
  }

  private report(problem: string): void {
    this.allProblems.push(`After move ${this.actions.length}: ${problem}`);
    this.update({ problems: [...this.snapshot.problems, problem] });
  }

  private apply(chosen: Action, reason: TradeReason | null = null): string | null {
    // Dice are truly random. Recording the randomness in the action keeps replays exact.
    const action = chosen.type === 'roll' ? { ...chosen, entropy: freshEntropy() } : chosen;
    const result = applyAction(this.state, action);
    if (!result.ok) return result.error.message;
    this.state = result.state;
    this.events.push(...result.events);
    this.actions.push(action);
    // A finished game stays saved until the next one starts, so that a reload keeps the result.
    const saveStatus = saveGame(this.savedGame(), this.owner);
    const next = this.visiblePart();
    const visible = getVisibleEvents(result.events, HUMAN);
    const waits = [...this.eventWatchers].map((watcher) => watcher(visible, next.view) ?? 0);
    const scene = Math.max(0, ...waits);
    // Nobody has time for faces at full speed.
    if (this.speed !== 'instant' && this.emoteWatchers.size > 0)
      this.comeBack(reactionsTo(visible, next.view.players.length, scene));
    const pause = PAUSE[this.speed] * (PAUSE_SCALE[action.type] ?? 1);
    const least = action.player === HUMAN ? 0 : pause;
    const breath = scene > 0 ? pause * BREATH : 0;
    // A turn ends under the sign that names the next player, so nothing needs to wait for that.
    const length = action.type === 'endTurn' && scene > 0 ? scene : Math.max(least, scene + breath);
    this.busyUntil = performance.now() + length;
    const tradeReasons = this.snapshot.tradeReasons.map((old, id) => {
      if (next.view.phase.kind !== 'tradePending') return null;
      if (id === action.player) return reason;
      return action.type === 'offerTrade' ? null : old;
    });
    this.update({ ...next, suggestion: null, tradeReasons, saveStatus });
    return null;
  }

  private ask(
    player: PlayerId,
    level: OpponentLevel | 'advisor',
    personality: Personality,
    purpose: 'move' | 'suggest',
  ) {
    const input: Omit<BotInput, 'rng' | 'budget'> = {
      view: getPlayerView(this.state, player),
      history: getVisibleEvents(this.events, player),
      legal: getLegalActions(this.state, player),
      personality,
    };
    // Tied to the move number, so a resumed game's bots play as they would have.
    const seed = `${this.setup.seed}/${purpose}/${player}/${this.actions.length}`;
    if (purpose === 'move') return this.client.decide(level, input, seed);
    this.adviser ??= this.makeAdviser();
    return this.adviser.decide(level, input, seed);
  }

  /** Plays computer moves until the game waits for the human only, or is over. */
  private async runBots(): Promise<void> {
    if (this.running || this.snapshot.introOpen) return;
    this.running = true;
    try {
      while (!this.disposed) {
        const { phase, activePlayer } = this.state;
        const player = playersToAct(phase, activePlayer).find((id) => id !== HUMAN);
        if (player === undefined) break;
        this.update({ waitingFor: player });
        await this.playBotMove(player);
      }
    } catch (error) {
      // The client already swaps in legal moves, so this is a real defect. Say so, don't hang.
      if (!this.disposed) this.report(error instanceof Error ? error.message : String(error));
    } finally {
      this.running = false;
      if (!this.disposed) this.update({ waitingFor: null });
    }
  }

  private async playBotMove(player: PlayerId): Promise<void> {
    const { level, personality } = this.snapshot.opponents[player]!;
    const askedAt = this.actions.length;
    // Thinking happens while the last move is still being shown.
    const decision = await this.ask(player, level, personality, 'move');
    if (this.disposed) return;
    await this.pause(this.busyUntil - performance.now());
    if (this.pausedBy.size > 0) await new Promise<void>((resolve) => (this.resume = resolve));
    if (this.disposed) return;
    // The human can act meanwhile, by discarding or withdrawing an offer. The answer then belongs
    // to an old position, so the loop asks again.
    if (this.actions.length !== askedAt) return;
    if (decision.error !== undefined) this.report(decision.error);

    const label = decision.explanation?.[0]?.label;
    const reason = TRADE_REASONS.find((known) => known === label) ?? null;
    const problem = this.apply(decision.action, reason);
    if (problem !== null) throw new Error(`A computer player's move was refused: ${problem}`);
    this.declineOffer();
    if (decision.explanation) {
      const move = { player, action: decision.action, explanation: decision.explanation };
      this.update({
        lastMoves: this.snapshot.lastMoves.map((old, id) => (id === player ? move : old)),
      });
    }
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
