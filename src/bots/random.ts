import { emptyCounts, nextFloat, nextInt, RESOURCES } from '../engine/index.ts';
import type { Action, ActionType, ResourceCounts, Rng } from '../engine/index.ts';
import type { Bot, BotInput } from './types.ts';

/** How many cards this player still has to throw away; 0 outside the discard phase. */
export const cardsOwed = ({ view }: BotInput): number =>
  view.phase.kind === 'discarding' ? (view.phase.owed[view.viewer] ?? 0) : 0;

/** Draws `count` cards from the hand, each card equally likely. */
const randomDiscard = (hand: ResourceCounts, count: number, rng: Rng): ResourceCounts => {
  const left = { ...hand };
  const cards = emptyCounts();
  let total = RESOURCES.reduce((sum, r) => sum + left[r], 0);
  for (let i = 0; i < count; i++) {
    let pick = nextInt(rng, total--);
    for (const r of RESOURCES) {
      if (pick < left[r]) {
        left[r]--;
        cards[r]++;
        break;
      }
      pick -= left[r];
    }
  }
  return cards;
};

const pickWeighted = (
  legal: Action[],
  weights: Partial<Record<ActionType, number>>,
  rng: Rng,
): Action => {
  const weightOf = (action: Action) => weights[action.type] ?? 1;
  let pick = nextFloat(rng) * legal.reduce((sum, action) => sum + weightOf(action), 0);
  for (const action of legal) {
    pick -= weightOf(action);
    if (pick < 0) return action;
  }
  return legal[legal.length - 1]!;
};

/**
 * Chooses among the listed actions with fixed weights. It never opens a trade itself, and every
 * other action spends something or ends the turn, so its turns are always finite.
 */
const createWeightedBot = (weights: Partial<Record<ActionType, number>>): Bot => ({
  decide(input) {
    const { view, legal, rng } = input;
    const owed = cardsOwed(input);
    if (owed > 0) {
      const cards = randomDiscard(view.own.hand, owed, rng);
      return { action: { player: view.viewer, type: 'discard', cards } };
    }
    if (legal.length === 0) throw new Error(`Nothing to decide in phase ${view.phase.kind}`);
    return { action: pickWeighted(legal, weights, rng) };
  },
});

export const createRandomBot = (): Bot => createWeightedBot({});

export const createWeightedRandomBot = (): Bot =>
  createWeightedBot({ buildCity: 10_000, buildSettlement: 1_000, buyDevCard: 100 });
