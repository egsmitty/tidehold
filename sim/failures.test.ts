import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { playReplay } from '../src/engine/index.ts';
import type { GameState, Replay } from '../src/engine/index.ts';
import { playGame } from './game.ts';
import { saveFailures } from './report.ts';

// Pretends that a rule breaks on turn 3, to see that a violation is caught, saved and replayable.
vi.mock('./invariants.ts', () => ({
  findViolations: (state: GameState) => (state.turn === 3 ? ['made up'] : []),
}));

it('saves a replay that leads straight to the violation', () => {
  const result = playGame({
    config: {
      playerCount: 3,
      boardType: 'classic',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
    },
    seed: 'broken',
    seats: [{ level: 'random' }, { level: 'random' }, { level: 'random' }],
    iterations: 1,
    turnCap: 2000,
    check: true,
  });
  expect(result).toMatchObject({
    winner: null,
    capped: false,
    failure: { kind: 'violation', message: 'made up' },
  });

  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const folder = mkdtempSync(join(tmpdir(), 'tidehold-'));
  try {
    expect(saveFailures([result], folder)).toBe(1);
    expect(readdirSync(folder)).toEqual(['violation-broken.json']);
    const saved = JSON.parse(readFileSync(join(folder, 'violation-broken.json'), 'utf8')) as Replay;
    expect(playReplay(saved).state.turn).toBe(3);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
