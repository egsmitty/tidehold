import { createHeuristicBot } from './heuristic.ts';
import { EASY, FULL_STRENGTH, MEDIUM } from './position.ts';
import { createSearchBot } from './search/hard.ts';
import { createRandomBot, createWeightedRandomBot } from './random.ts';
import type { Bot, BotLevel } from './types.ts';
import type { Weights } from './weights.ts';

export { PERSONALITIES } from './personalities.ts';
export { TRADE_REASONS } from './trading.ts';
export type { TradeReason } from './trading.ts';
export { FEATURES, WEIGHTS } from './weights.ts';
export type { Weights } from './weights.ts';
export type { Bot, BotDecision, BotInput, BotLevel, Personality } from './types.ts';

/** `weights` replaces the usual evaluation weights, for tuning by self-play. */
export const createBot = (level: BotLevel, options: { weights?: Weights } = {}): Bot => {
  const tuned = options.weights ? { weights: options.weights } : {};
  switch (level) {
    case 'random':
      return createRandomBot();
    case 'weightedRandom':
      return createWeightedRandomBot();
    case 'easy':
      return createHeuristicBot({ ...EASY, ...tuned });
    case 'medium':
      return createHeuristicBot({ ...MEDIUM, ...tuned });
    case 'hard':
      return createSearchBot({ ...FULL_STRENGTH, ...tuned });
  }
};
export { HARD_ITERATIONS } from './search/hard.ts';
