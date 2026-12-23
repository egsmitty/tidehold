import {
  applyAction,
  createGame,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  playersToAct,
  playReplay,
  pointsOf,
  seedToState,
} from '../src/engine/index.ts';
import type { Action, GameConfig, GameEvent, PlayerId, Replay } from '../src/engine/index.ts';
import { createBot } from '../src/bots/index.ts';
import type { BotLevel, Personality, Weights } from '../src/bots/index.ts';
import { fuzzTrade } from './fuzzTrades.ts';
import { findViolations } from './invariants.ts';

export interface Seat {
  level: BotLevel;
  personality?: Personality;
  /** Replaces the bot's normal evaluation weights; used by the tuner. */
  weights?: Weights;
}

/** Everything that determines a game. Plain data, so that it can be sent to a worker thread. */
export interface GameSpec {
  config: GameConfig;
  seed: string;
  seats: Seat[];
  /** Search budget per decision. Never wall-clock time, so that results can be reproduced. */
  iterations: number;
  turnCap: number;
  /** Check every invariant after every action, and add random trade offers. */
  check: boolean;
}

export interface GameFailure {
  kind: 'crash' | 'illegal' | 'violation' | 'replay' | 'stuck';
  message: string;
  replay: Replay;
}

export interface GameResult {
  /** null when the game was capped or failed. */
  winner: PlayerId | null;
  points: number[];
  turns: number;
  actions: number;
  capped: boolean;
  failure: GameFailure | null;
}

/** Far above anything a real turn needs; reaching it means the game goes round in circles. */
const MAX_ACTIONS_PER_TURN = 2000;

class Problem extends Error {
  readonly kind: GameFailure['kind'];
  constructor(kind: GameFailure['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

export const playGame = (spec: GameSpec): GameResult => {
  const { config, seed, seats, iterations, turnCap, check } = spec;
  const played: Action[] = [];
  let points: number[] = seats.map(() => 0);
  let turn = 0;

  const finish = (winner: PlayerId | null, failure: GameFailure | null): GameResult => ({
    winner,
    points,
    turns: turn,
    actions: played.length,
    capped: winner === null && failure === null,
    failure,
  });

  try {
    const game = createGame(config, seed);
    let state = game.state;
    const bots = seats.map(({ level, weights }) => createBot(level, { weights }));
    const rngs = seats.map((_, id) => ({ state: seedToState(`${seed}/bot ${id}`) }));
    const fuzzRng = { state: seedToState(`${seed}/trades`) };
    /** What each player has seen; bots get only their own. */
    const histories: GameEvent[][] = seats.map(() => []);
    const record = (events: GameEvent[]) =>
      histories.forEach((history, id) => history.push(...getVisibleEvents(events, id)));
    const verify = () => {
      const violations = findViolations(state);
      if (violations.length) throw new Problem('violation', violations.join('; '));
    };

    record(game.events);
    if (check) verify();
    let actionsThisTurn = 0;

    while (state.phase.kind !== 'gameOver' && state.turn <= turnCap) {
      const player = playersToAct(state.phase, state.activePlayer)[0];
      if (player === undefined) throw new Problem('stuck', `Nobody to act in ${state.phase.kind}`);

      const view = getPlayerView(state, player);
      const action =
        (check ? fuzzTrade(view, fuzzRng) : null) ??
        bots[player]!.decide({
          view,
          history: histories[player]!,
          legal: getLegalActions(state, player),
          rng: rngs[player]!,
          budget: { iterations },
          personality: seats[player]!.personality,
        }).action;

      // Recorded first, so that the replay of a crash ends with the action that caused it.
      played.push(action);
      const result = applyAction(state, action);
      if (!result.ok) {
        const who = `Player ${player} (${seats[player]!.level})`;
        throw new Problem('illegal', `${who}: ${JSON.stringify(action)}: ${result.error.message}`);
      }
      actionsThisTurn = result.state.turn === turn ? actionsThisTurn + 1 : 0;
      state = result.state;
      turn = state.turn;
      record(result.events);
      if (check) verify();
      if (actionsThisTurn > MAX_ACTIONS_PER_TURN) {
        throw new Problem('stuck', `Turn ${turn} passed ${MAX_ACTIONS_PER_TURN} actions`);
      }
    }

    points = state.players.map((_, id) => pointsOf(state, id).total);
    if (check) {
      const again = playReplay({ version: 1, config, seed, actions: played });
      if (JSON.stringify(again.state) !== JSON.stringify(state)) {
        throw new Problem('replay', 'Replaying the actions gave a different final state');
      }
    }
    return finish(state.phase.kind === 'gameOver' ? state.phase.winner : null, null);
  } catch (error) {
    const kind = error instanceof Problem ? error.kind : 'crash';
    const message =
      error instanceof Problem ? error.message : String((error as Error).stack ?? error);
    return finish(null, {
      kind,
      message,
      replay: { version: 1, config, seed, actions: played },
    });
  }
};
