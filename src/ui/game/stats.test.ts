import { expect, it } from 'vitest';
import { emptyCounts } from '../../engine/index.ts';
import type { GameEvent } from '../../engine/types.ts';
import { collectStats, expectedRolls } from './stats.ts';

const cards = (change: Partial<ReturnType<typeof emptyCounts>>) => ({
  ...emptyCounts(),
  ...change,
});

it('counts rolls by total, from 2 to 12', () => {
  const rolled = (a: number, b: number): GameEvent => ({ type: 'rolled', player: 0, dice: [a, b] });
  const { rolls, rollCount } = collectStats(
    [rolled(1, 1), rolled(6, 6), rolled(3, 4), rolled(6, 1)],
    3,
  );
  expect(rolls).toEqual([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]);
  expect(rollCount).toBe(4);
});

it('adds up what came from the dice, starting cards and Harvest, and nothing else', () => {
  const events: GameEvent[] = [
    { type: 'startingCards', player: 1, cards: cards({ wood: 1, rock: 2 }) },
    { type: 'turnStarted', player: 0, turn: 1 },
    {
      type: 'produced',
      gains: [cards({ sheep: 2 }), cards({ wood: 1 }), emptyCounts()],
      short: [],
    },
    { type: 'harvested', player: 0, cards: cards({ sheep: 1, wheat: 1 }) },
    { type: 'turnStarted', player: 1, turn: 2 },
    { type: 'stole', player: 1, victim: 0, resource: 'sheep' },
    { type: 'supplyTraded', player: 1, give: 'wood', giveCount: 4, want: 'brick' },
  ];
  const { gained, turns } = collectStats(events, 3);
  expect(gained).toEqual([
    cards({ sheep: 3, wheat: 1 }),
    cards({ wood: 2, rock: 2 }),
    emptyCounts(),
  ]);
  expect(turns).toBe(2);
});

it('starts at nothing', () => {
  expect(collectStats([], 4)).toEqual({
    rolls: Array(11).fill(0),
    rollCount: 0,
    gained: Array(4).fill(emptyCounts()),
    turns: 0,
  });
});

it('expects 36 rolls to spread like two dice', () => {
  expect(expectedRolls(36)).toEqual([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]);
});
