import { countCards, emptyCounts, RESOURCES } from '../engine/index.ts';
import type { ResourceCounts } from '../engine/index.ts';
import { handPlan, handValue } from './evaluate.ts';
import type { Position } from './position.ts';

/** Every way to give up exactly `count` cards from `hand`. */
const waysToDiscard = (hand: ResourceCounts, count: number): ResourceCounts[] => {
  const ways: ResourceCounts[] = [];
  const cards = emptyCounts();
  const choose = (i: number, left: number): void => {
    if (left === 0) {
      ways.push({ ...cards });
      return;
    }
    const r = RESOURCES[i];
    if (r === undefined) return;
    for (let n = Math.min(left, hand[r]); n >= 0; n--) {
      cards[r] = n;
      choose(i + 1, left - n);
    }
    cards[r] = 0;
  };
  choose(0, count);
  return ways;
};

/** Keeps the cards that leave us closest to our next build. */
export const chooseDiscard = (position: Position, count: number): ResourceCounts => {
  const { state, me, weights } = position;
  const { hand } = state.players[me]!;
  const plan = handPlan(state, me);
  const kept = emptyCounts();
  let best = emptyCounts();
  let bestValue = -Infinity;
  for (const cards of waysToDiscard(hand, count)) {
    for (const r of RESOURCES) kept[r] = hand[r] - cards[r];
    // A varied remainder is easier to build on, which settles most ties.
    const kinds = RESOURCES.filter((r) => kept[r] > 0).length;
    const value = handValue(kept, plan, weights) + 0.05 * kinds;
    if (value > bestValue) {
      bestValue = value;
      best = cards;
    }
  }
  if (countCards(best) !== count) throw new Error(`Cannot discard ${count} cards`);
  return best;
};
