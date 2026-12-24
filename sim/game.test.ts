import { describe, expect, it } from 'vitest';
import { playReplay } from '../src/engine/index.ts';
import { playGame } from './game.ts';
import type { GameSpec } from './game.ts';
import { winInterval } from './report.ts';

const spec: GameSpec = {
  config: {
    playerCount: 3,
    boardType: 'randomAll',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  seed: 'runner',
  seats: [{ level: 'random' }, { level: 'weightedRandom' }, { level: 'random' }],
  iterations: 1,
  turnCap: 2000,
  check: true,
};

describe('playGame', () => {
  it('finishes a checked game and gives the same result every time', () => {
    const result = playGame(spec);
    expect(result.failure).toBeNull();
    expect(result.capped).toBe(false);
    expect(result.points[result.winner!]).toBeGreaterThanOrEqual(10);
    expect(playGame(spec)).toEqual(result);
  });

  it('stops at the turn cap without a winner', () => {
    const result = playGame({ ...spec, turnCap: 5 });
    expect(result).toMatchObject({ winner: null, capped: true, failure: null });
    expect(result.turns).toBe(6);
  });

  it('turns a crash into a report whose replay reaches the same point', () => {
    // A seat with no bot makes the runner throw when that seat is asked to move.
    const seats = [spec.seats[0]!, spec.seats[1]!];
    const { failure } = playGame({ ...spec, seats });
    expect(failure).toMatchObject({ kind: 'crash' });
    expect(() => playReplay(failure!.replay)).not.toThrow();
  });
});

describe('winInterval', () => {
  it('matches the published Wilson score values', () => {
    const [low, high] = winInterval(10, 100);
    expect(low).toBeCloseTo(0.0552, 3);
    expect(high).toBeCloseTo(0.1744, 3);
  });

  it('stays inside 0 and 1', () => {
    expect(winInterval(0, 10)[0]).toBe(0);
    expect(winInterval(10, 10)[1]).toBe(1);
  });
});
