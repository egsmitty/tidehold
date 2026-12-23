import { describe, expect, it } from 'vitest';
import {
  type Action,
  type GameState,
  HEXES,
  VERTICES,
  getLegalActions,
  getPlayerView,
} from '../../engine/index.ts';
import { emptyIsland, give, place, setHex } from '../../engine/testkit.ts';
import { createCardCounter } from '../counting.ts';
import { FULL_STRENGTH, readPosition } from '../position.ts';
import { SEARCH } from './hard.ts';
import { comparePlayouts } from './sampling.ts';

/** Four players at home on good hexes, early in the game. */
const HOMES = [18, 2, 7, 11];
const homeOf = (player: number) =>
  HEXES[HOMES[player]!]!.vertices.find((v) => VERTICES[v]!.hexes.length === 3)!;
const table = (): GameState => {
  const state = emptyIsland();
  setHex(state, 18, 'mountains', 8);
  setHex(state, 2, 'forest', 6);
  setHex(state, 7, 'pasture', 5);
  setHex(state, 11, 'fields', 9);
  setHex(state, 0, 'hills', 4);
  HOMES.forEach((_, player) => place(state, player, homeOf(player)));
  return state;
};

/** What the search picks. The first move is its instinct, which it keeps unless shown better. */
const search = (state: GameState, moves: Action[]): Action => {
  const position = readPosition(
    {
      view: getPlayerView(state, 0),
      history: [],
      legal: getLegalActions(state, 0),
      rng: { state: 1 },
      budget: { iterations: 900 },
    },
    FULL_STRENGTH,
    createCardCounter(),
  );
  return comparePlayouts(position, moves, { state: 1 }, SEARCH);
};

// These fail if the search ever comes to prefer bad outcomes, which legality tests would not notice.
describe('what the search prefers', () => {
  it('builds the city it can afford instead of ending the turn, whatever its instinct', () => {
    const state = table();
    give(state, 0, { wheat: 2, rock: 3 });
    const city: Action = { player: 0, type: 'buildCity', vertex: homeOf(0) };
    const pass: Action = { player: 0, type: 'endTurn' };
    expect(search(state, [pass, city])).toEqual(city);
    expect(search(state, [city, pass])).toEqual(city);
  });

  it('does not put the robber on its own best hex', () => {
    const state = table();
    state.phase = { kind: 'movingRobber', resume: 'actions' };
    const own: Action = { player: 0, type: 'moveRobber', hex: HOMES[0]! };
    const rival: Action = { player: 0, type: 'moveRobber', hex: HOMES[1]! };
    expect(search(state, [own, rival])).toEqual(rival);
    expect(search(state, [rival, own])).toEqual(rival);
  });
});
