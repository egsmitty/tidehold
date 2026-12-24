import type { Action, GameEvent, PlayerView, Rng } from '../engine/index.ts';

/**
 * The game offers easy, medium and hard. `advisor` is Hard without its lapses and gives the human
 * suggestions; `heuristic` is the same without search, to measure what searching adds.
 */
export type BotLevel =
  'random' | 'weightedRandom' | 'easy' | 'medium' | 'hard' | 'advisor' | 'heuristic';
export type Personality = 'expander' | 'cityBuilder' | 'army' | 'balanced';

/** Everything a bot is ever told. The full game state is deliberately not here. */
export interface BotInput {
  view: PlayerView;
  /** Every event so far, as this player was allowed to see it. */
  history: GameEvent[];
  /** From getLegalActions; offers, discards and counters are not listed there. */
  legal: Action[];
  /** The bot's own generator, separate from the game's. */
  rng: Rng;
  budget: { iterations: number; deadline?: () => boolean };
  personality?: Personality;
}

export interface BotDecision {
  action: Action;
  /** The score breakdown shown in study mode. */
  explanation?: { label: string; value: number }[];
  /** Other moves the search looked at, best first by the plain evaluation. */
  alternatives?: Action[];
}

export interface Bot {
  decide(input: BotInput): BotDecision;
}
