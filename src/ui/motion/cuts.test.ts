import { describe, expect, it } from 'vitest';
import { createGame, getPlayerView } from '../../engine/index.ts';
import type { GameEvent, PlayerView } from '../../engine/types.ts';
import { CUT_MS } from './cuts.ts';
import { planScene } from './scene.ts';

const { state } = createGame(
  {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  'cuts',
  3,
);
const view = getPlayerView(state, 0);
const withPoints = (points: number[]): PlayerView => ({
  ...view,
  players: view.players.map((p, i) => ({ ...p, visiblePoints: points[i]! })),
});
const kinds = (events: GameEvent[], before = view, after = view) =>
  planScene(events, before, after, true).cuts.map(({ cut }) => cut.kind);

describe('big moments', () => {
  const theft: GameEvent[] = [
    { type: 'robberMoved', player: 1, hex: 3 },
    { type: 'stole', player: 1, victim: 0, resource: 'wheat' },
  ];

  it('hold back everything that follows, the log included', () => {
    const plain = planScene(theft, view, view);
    const grand = planScene(theft, view, view, true);
    expect(plain.cuts).toEqual([]);
    expect(grand.cuts).toHaveLength(1);
    const over = grand.cuts[0]!.start + CUT_MS.heist;
    expect(grand.flights[0]!.start).toBeGreaterThanOrEqual(over);
    expect(grand.told[1]).toBeGreaterThanOrEqual(over);
    expect(grand.length).toBe(plain.length + CUT_MS.heist);
  });

  it('keep the secret of a theft between two others', () => {
    expect(kinds([{ type: 'stole', player: 1, victim: 2, resource: null }])).toEqual([]);
  });

  it('come for a 7, but not before the dice can be read', () => {
    const roll = (dice: [number, number]): GameEvent[] => [{ type: 'rolled', player: 1, dice }];
    const { cuts, told } = planScene(roll([3, 4]), view, view, true);
    expect(cuts[0]!.cut.kind).toBe('seven');
    expect(cuts[0]!.start).toBeGreaterThanOrEqual(told[0]!);
    expect(kinds(roll([3, 5]))).toEqual([]);
  });

  it('warn once when somebody is a point away, and never over a win', () => {
    const [before, after] = [withPoints([2, 8, 3, 3]), withPoints([2, 9, 3, 3])];
    const road: GameEvent = { type: 'builtSettlement', player: 1, vertex: 4, free: false };
    expect(kinds([road], before, after)).toEqual(['matchPoint']);
    expect(kinds([road], after, after)).toEqual([]);
    const won: GameEvent = { type: 'gameWon', winner: 1, points: [] };
    expect(kinds([road, won], before, after)).toEqual([]);
  });
});
