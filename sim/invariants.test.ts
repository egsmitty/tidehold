import { describe, expect, it } from 'vitest';
import { createGame, EDGES, HEXES, VERTICES } from '../src/engine/index.ts';
import type { GameState } from '../src/engine/index.ts';
import { findViolations, longestTrail } from './invariants.ts';

const newGame = (): GameState =>
  createGame(
    {
      playerCount: 4,
      boardType: 'randomAll',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
    },
    'invariants',
  ).state;

describe('invariant checker', () => {
  it('accepts a new game', () => {
    expect(findViolations(newGame())).toEqual([]);
  });

  // A checker that never complains is worthless, so each rule is broken on purpose.
  const breakages: [string, RegExp, (state: GameState) => void][] = [
    ['a card from nowhere', /20 wood/, (s) => s.players[0]!.hand.wood++],
    [
      'a negative count',
      /player 1's rock is -1/,
      (s) => {
        s.players[1]!.hand.rock--;
        s.supply.rock++;
      },
    ],
    ['a lost development card', /development|cards exist/, (s) => s.deck.pop()],
    ['a road that left the stock twice', /roads on the board/, (s) => s.players[2]!.stock.roads--],
    [
      'adjacent buildings',
      /adjacent/,
      (s) => {
        EDGES[0]!.vertices.forEach((v) => (s.buildings[v] = { player: 0, kind: 'settlement' }));
        s.players[0]!.stock.settlements -= 2;
      },
    ],
    ['an undeserved award', /Largest Army with only 0/, (s) => (s.largestArmy = 1)],
    ['a wrong road length', /road length is 3/, (s) => (s.players[0]!.roadLength = 3)],
  ];
  it.each(breakages)('notices %s', (_name, complaint, damage) => {
    const state = newGame();
    damage(state);
    expect(findViolations(state).join('; ')).toMatch(complaint);
  });
});

describe('longestTrail', () => {
  const hex = HEXES[9]!;

  it('counts a loop with a tail once around', () => {
    const state = newGame();
    hex.edges.forEach((edge) => (state.roads[edge] = 0));
    const tail = VERTICES[hex.vertices[0]!]!.edges.find((edge) => !hex.edges.includes(edge))!;
    state.roads[tail] = 0;
    expect(longestTrail(state, 0)).toBe(7);
  });

  it('is cut by an opponent but not by an own building', () => {
    const state = newGame();
    hex.edges.slice(0, 4).forEach((edge) => (state.roads[edge] = 0));
    const middle = hex.vertices[2]!;
    state.buildings[middle] = { player: 0, kind: 'settlement' };
    expect(longestTrail(state, 0)).toBe(4);
    state.buildings[middle] = { player: 1, kind: 'settlement' };
    expect(longestTrail(state, 0)).toBe(2);
  });
});
