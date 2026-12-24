import { expect, it } from 'vitest';
import { playGame } from '../sim/game.ts';
import type { BotLevel } from '../src/bots/index.ts';

/** Wins for `single` against three of `others`, taking every seat on each board. */
const wins = (single: BotLevel, others: BotLevel, boards: number): number => {
  let won = 0;
  for (let game = 0; game < boards * 4; game++) {
    const { winner, failure } = playGame({
      config: {
        playerCount: 4,
        boardType: 'randomAll',
        targetPoints: 10,
        houseRules: {
          friendlyRobber: false,
          eventDeck: false,
          marketDay: false,
          tradeFirst: false,
        },
      },
      seed: `levels-${Math.floor(game / 4)}`,
      seats: [0, 1, 2, 3].map((seat) => ({ level: seat === game % 4 ? single : others })),
      iterations: 1,
      turnCap: 400,
      check: false,
    });
    expect(failure).toBeNull();
    if (winner === game % 4) won++;
  }
  return won / (boards * 4);
};

// Wide margins: `npm run bench` gives the real figures.
it('keeps Easy below Medium', () => {
  expect(wins('easy', 'medium', 15)).toBeLessThan(0.25);
}, 60_000);
it('keeps Medium above Easy', () => {
  expect(wins('medium', 'easy', 10)).toBeGreaterThan(0.3);
}, 60_000);
