import { expect, it } from 'vitest';
import type { PlayerPublicInfo, PointBreakdown } from '../../engine/types.ts';
import { standings } from './standings.ts';

const points = (settlements: number, victoryCards = 0): PointBreakdown => ({
  settlements,
  cities: 0,
  longestRoad: 0,
  largestArmy: 0,
  victoryCards,
  total: settlements + victoryCards,
});
const holding = (devCount: number): PlayerPublicInfo => ({
  handCount: 0,
  devCount,
  playedDevCards: { knight: 0, victoryPoint: 0, roadBuilder: 0, harvest: 0, monopoly: 0 },
  stock: { roads: 0, settlements: 0, cities: 0 },
  roadLength: 0,
  visiblePoints: 0,
});
/** "player: best-worst", with = for a certain tie. */
const places = (...args: Parameters<typeof standings>) =>
  standings(...args).map(
    ({ player, bestPlace, worstPlace, tied }) =>
      `${player}: ${bestPlace}-${worstPlace}${tied ? '=' : ''}`,
  );

it('puts the winner first, then the others by points', () => {
  const none = [0, 0, 0, 0].map(holding);
  expect(places([points(4), points(6), points(10), points(5)], 2, none)).toEqual([
    '2: 1-1',
    '1: 2-2',
    '3: 3-3',
    '0: 4-4',
  ]);
});

it('gives equal points the same place, whatever the seats', () => {
  const none = [0, 0, 0, 0].map(holding);
  expect(places([points(6), points(10), points(6), points(4)], 1, none)).toEqual([
    '1: 1-1',
    '0: 2-2=',
    '2: 2-2=',
    '3: 4-4',
  ]);
});

it('leaves the order open where secret cards could change it', () => {
  const hands = [0, 0, 2, 1].map(holding);
  expect(places([points(6), points(10), points(5), points(3)], 1, hands)).toEqual([
    '1: 1-1',
    '0: 2-3',
    '2: 2-3',
    '3: 4-4',
  ]);
});

it('knows how many point cards are left to be secret', () => {
  // The winner showed all five, so the cards in other hands are something else.
  const hands = [0, 0, 4].map(holding);
  expect(places([points(6), points(5, 5), points(5)], 1, hands)).toEqual([
    '1: 1-1',
    '0: 2-2',
    '2: 3-3',
  ]);
});
