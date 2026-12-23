import { expect, it } from 'vitest';
import { emptyCounts } from '../../engine/index.ts';
import type { GameEvent } from '../../engine/types.ts';
import { bestMoment } from './bestMoment.ts';

const roll = (turn: number, wood: number): GameEvent[] => [
  { type: 'turnStarted', player: 1, turn },
  { type: 'rolled', player: 1, dice: [4, 4] },
  { type: 'produced', gains: [{ ...emptyCounts(), wood }, emptyCounts()], short: [] },
];

it('remembers the largest haul, then an award, or nothing', () => {
  const road: GameEvent = { type: 'longestRoadChanged', holder: 0 };
  expect(bestMoment([...roll(3, 4), road, ...roll(5, 6), ...roll(8, 6)])).toBe(
    'Your best moment: the 8 on turn 5 that brought you 6 cards.',
  );
  expect(bestMoment([...roll(3, 2), road])).toBe(
    'Your best moment: taking Longest Road on turn 3.',
  );
  expect(bestMoment(roll(3, 1))).toBeNull();
});
