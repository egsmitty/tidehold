import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type PlayerId,
  VERTICES,
  createGame,
  getLegalActions,
  getPlayerView,
} from '../engine/index.ts';
import { boardInfo } from './boardInfo.ts';
import { createCardCounter } from './counting.ts';
import { scoreSettlements } from './opening.ts';
import { FULL_STRENGTH, readPosition } from './position.ts';
import type { Profile } from './position.ts';
import { WEIGHTS, personalWeights } from './weights.ts';

describe('personalities', () => {
  it('each care more about their own goal than the balanced player does', () => {
    const [balanced, expander, cityBuilder, army] = (
      ['balanced', 'expander', 'cityBuilder', 'army'] as const
    ).map((personality) => personalWeights(WEIGHTS, personality));
    expect(balanced).toEqual(WEIGHTS);
    expect(expander!.roadProgress[1]).toBeGreaterThan(balanced!.roadProgress[1]);
    expect(cityBuilder!.cityReady[1]).toBeGreaterThan(balanced!.cityReady[1]);
    expect(army!.armyProgress[1]).toBeGreaterThan(balanced!.armyProgress[1]);
  });
});

describe('the first settlement', () => {
  const setup = (seed: string): GameState =>
    createGame(
      {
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
      seed,
    ).state;
  const values = (state: GameState, player: PlayerId, profile: Profile) =>
    new Map(
      scoreSettlements(
        readPosition(
          {
            view: getPlayerView(state, player),
            history: [],
            legal: getLegalActions(state, player),
            rng: { state: 1 },
            budget: { iterations: 0 },
          },
          profile,
          createCardCounter(),
        ),
      ).map(({ action, value }) => [action.type === 'buildSettlement' && action.vertex, value]),
    );

  it('counts on rivals taking the best corners before the second one', () => {
    for (const seed of ['a', 'b', 'c']) {
      const first = setup(seed);
      // The first to place waits for six rival picks before the second; the last waits for none.
      const last: GameState = { ...first, setupPlaced: 3 };
      const [early, late] = [first, last].map((s) => values(s, s.activePlayer, FULL_STRENGTH));
      const shared = [...early!].filter(([vertex]) => late!.has(vertex));
      expect(shared.length).toBeGreaterThan(5);
      for (const [vertex, value] of shared) expect(value).toBeLessThan(late!.get(vertex)!);
    }
  });

  it('prefers corners that produce', () => {
    const state = setup('d');
    const scores = [...values(state, state.activePlayer, FULL_STRENGTH)];
    const [best] = scores.reduce((a, b) => (b[1] > a[1] ? b : a));
    const { spotValue } = boardInfo(state.board);
    const better = VERTICES.filter((_, v) => spotValue[v]! > spotValue[best as number]!).length;
    expect(better).toBeLessThan(12);
  });
});
