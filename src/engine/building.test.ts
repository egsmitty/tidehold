import { describe, expect, it } from 'vitest';
import {
  COSTS,
  EDGES,
  type Harbor,
  VERTICES,
  getLegalActions,
  longestTrail,
  supplyRates,
} from './index.ts';
import {
  cards,
  coast,
  coastCorner,
  emptyIsland,
  give,
  pave,
  place,
  refused,
  rigRoll,
  run,
} from './testkit.ts';

/** An inland corner with three neighbors that each have three neighbors. */
const HUB = VERTICES.findIndex(
  (v) => v.neighbors.length === 3 && v.neighbors.every((n) => VERTICES[n]!.edges.length === 3),
);
const [SPOKE_A, SPOKE_B] = VERTICES[HUB]!.edges as [number, number, number];
const otherEnd = (edge: number, vertex: number) => EDGES[edge]!.vertices.find((v) => v !== vertex)!;

describe('roads', () => {
  it('cost 1 wood and 1 brick, paid to the supply', () => {
    const state = emptyIsland();
    place(state, 0, HUB);
    expect(refused(state, { player: 0, type: 'buildRoad', edge: SPOKE_A })).toMatch(/costs/);
    give(state, 0, { wood: 1, brick: 1 });
    const after = run(state, { player: 0, type: 'buildRoad', edge: SPOKE_A }).state;
    expect(after.players[0]!.hand).toEqual(cards({}));
    expect(after.supply.wood).toBe(19);
    expect(after.players[0]!.stock.roads).toBe(14);
  });

  it('must connect to your own network, not an opponent’s', () => {
    const state = emptyIsland();
    give(state, 0, COSTS.road);
    place(state, 1, HUB);
    pave(state, 1, [SPOKE_A]);
    for (const edge of [SPOKE_B, ...EDGES[SPOKE_A]!.neighbors])
      expect(refused(state, { player: 0, type: 'buildRoad', edge })).toMatch(/connect/);
    expect(refused(state, { player: 0, type: 'buildRoad', edge: SPOKE_A })).toMatch(/already/);
  });

  it('cannot pass through an opponent’s building, but can pass your own', () => {
    for (const owner of [0, 1]) {
      const state = emptyIsland();
      give(state, 0, COSTS.road);
      pave(state, 0, [SPOKE_A]);
      place(state, owner, HUB);
      const action = { player: 0, type: 'buildRoad', edge: SPOKE_B } as const;
      if (owner === 0) expect(run(state, action).state.roads[SPOKE_B]).toBe(0);
      else expect(refused(state, action)).toMatch(/connect/);
    }
  });
});

describe('settlements', () => {
  it('need your road, open space and the full price', () => {
    const state = emptyIsland();
    const action = { player: 0, type: 'buildSettlement', vertex: HUB } as const;
    expect(refused(state, action)).toMatch(/costs/);
    give(state, 0, COSTS.settlement);
    expect(refused(state, action)).toMatch(/touch one of your roads/);
    pave(state, 1, [SPOKE_B]);
    expect(refused(state, action)).toMatch(/touch one of your roads/);
    pave(state, 0, [SPOKE_A]);
    const after = run(state, action).state;
    expect(after.buildings[HUB]).toEqual({ player: 0, kind: 'settlement' });
    expect(after.players[0]!.hand).toEqual(cards({}));
  });

  it.each([0, 1])('keep their distance from player %i’s buildings after setup', (owner) => {
    const state = emptyIsland();
    give(state, 0, COSTS.settlement);
    pave(state, 0, [SPOKE_A]);
    place(state, owner, otherEnd(SPOKE_B, HUB), owner === 0 ? 'city' : 'settlement');
    expect(refused(state, { player: 0, type: 'buildSettlement', vertex: HUB })).toMatch(
      /too close/,
    );
  });
});

describe('cities and piece limits', () => {
  it('replace your settlement and return the piece', () => {
    const state = emptyIsland();
    place(state, 0, HUB);
    place(state, 1, coastCorner(0));
    give(state, 0, { wheat: 4, rock: 6 });
    expect(refused(state, { player: 0, type: 'buildCity', vertex: coastCorner(0) })).toBeTruthy();
    expect(refused(state, { player: 0, type: 'buildCity', vertex: coastCorner(4) })).toBeTruthy();
    const after = run(state, { player: 0, type: 'buildCity', vertex: HUB }).state;
    expect(after.players[0]!.stock).toEqual({ roads: 15, settlements: 5, cities: 3 });
    expect(after.players[0]!.hand).toEqual(cards({ wheat: 2, rock: 3 }));
    expect(refused(after, { player: 0, type: 'buildCity', vertex: HUB })).toBeTruthy();
  });

  it('stop at 5 settlements until one is upgraded', () => {
    const state = emptyIsland();
    [0, 3, 6, 9, 12].forEach((i) => place(state, 0, coastCorner(i)));
    pave(state, 0, coast(15, 2));
    give(state, 0, { wood: 1, brick: 1, sheep: 1, wheat: 3, rock: 3 });
    const settle = { player: 0, type: 'buildSettlement', vertex: coastCorner(15) } as const;
    expect(refused(state, settle)).toMatch(/no settlements left/);
    const upgrade = { player: 0, type: 'buildCity', vertex: coastCorner(0) } as const;
    expect(run(state, upgrade, settle).state.players[0]!.stock.settlements).toBe(0);
  });

  it('stop at 4 cities', () => {
    const state = emptyIsland();
    [0, 3, 6, 9].forEach((i) => place(state, 0, coastCorner(i), 'city'));
    place(state, 0, coastCorner(12));
    give(state, 0, COSTS.city);
    expect(refused(state, { player: 0, type: 'buildCity', vertex: coastCorner(12) })).toMatch(
      /no cities left/,
    );
  });

  it('stop at 15 roads', () => {
    const state = emptyIsland();
    pave(state, 0, coast(0, 15));
    give(state, 0, COSTS.road);
    const edge = coast(15, 1)[0]!;
    expect(refused(state, { player: 0, type: 'buildRoad', edge })).toMatch(/no roads left/);
  });
});

describe('turn order', () => {
  it('allows nothing but a card before the roll', () => {
    const state = emptyIsland();
    place(state, 0, HUB);
    give(state, 0, { wood: 4, brick: 4, sheep: 4, wheat: 4, rock: 4 });
    state.phase = { kind: 'beforeRoll' };
    state.dice = null;
    expect(getLegalActions(state, 0)).toEqual([{ player: 0, type: 'roll' }]);
    for (const action of [
      { type: 'endTurn' },
      { type: 'buildRoad', edge: SPOKE_A },
      { type: 'buildCity', vertex: HUB },
      { type: 'buyDevCard' },
      { type: 'supplyTrade', give: 'wood', want: 'rock' },
      { type: 'offerTrade', terms: { give: cards({ wood: 1 }), want: cards({ rock: 1 }) } },
    ] as const)
      expect(refused(state, { player: 0, ...action })).toMatch(/Roll/);
  });

  it('allows one roll, only by the active player, and passes clockwise', () => {
    const start = rigRoll(emptyIsland(), 5);
    expect(refused(start, { player: 1, type: 'roll' })).toMatch(/not your turn/);
    const rolled = run(start, { player: 0, type: 'roll' }).state;
    expect(refused(rolled, { player: 0, type: 'roll' })).toMatch(/already/);
    const next = run(rolled, { player: 0, type: 'endTurn' }).state;
    expect(next).toMatchObject({ activePlayer: 1, turn: 2, dice: null });
    next.activePlayer = 3;
    next.phase = { kind: 'actions' };
    expect(run(next, { player: 3, type: 'endTurn' }).state.activePlayer).toBe(0);
  });

  it('never changes the state it is given', () => {
    const state = emptyIsland();
    place(state, 0, HUB);
    give(state, 0, COSTS.road);
    const before = structuredClone(state);
    run(state, { player: 0, type: 'buildRoad', edge: SPOKE_A });
    refused(state, { player: 0, type: 'roll' });
    expect(state).toEqual(before);
  });
});

describe('supply rates', () => {
  it('are 4, then 3 and 2 with harbors, even one reached this turn', () => {
    const state = emptyIsland();
    const [generalEdge, sheepEdge] = [coast(0, 1)[0]!, coast(5, 1)[0]!];
    state.board.harbors = [
      { edge: generalEdge, kind: 'any' },
      { edge: sheepEdge, kind: 'sheep' },
    ];
    pave(state, 0, [...coast(0, 2), ...coast(5, 2)]);
    give(state, 0, { wood: 6, brick: 2, sheep: 8, wheat: 2 });
    const trade = (from: 'wood' | 'sheep') =>
      ({ player: 0, type: 'supplyTrade', give: from, want: 'rock' }) as const;

    expect(supplyRates(state, 0)).toEqual(
      cards({ wood: 4, brick: 4, sheep: 4, wheat: 4, rock: 4 }),
    );
    expect(run(state, trade('wood')).state.players[0]!.hand).toMatchObject({ wood: 2, rock: 1 });

    const general = run(state, {
      player: 0,
      type: 'buildSettlement',
      vertex: coastCorner(0),
    }).state;
    expect(supplyRates(general, 0).wood).toBe(3);
    expect(run(general, trade('wood')).state.players[0]!.hand).toMatchObject({ wood: 2, rock: 1 });

    const both = run(general, { player: 0, type: 'buildSettlement', vertex: coastCorner(5) }).state;
    expect(supplyRates(both, 0)).toEqual(cards({ wood: 3, brick: 3, sheep: 2, wheat: 3, rock: 3 }));
    expect(run(both, trade('sheep')).state.players[0]!.hand).toMatchObject({ sheep: 4, rock: 1 });
    expect(supplyRates(both, 1).sheep).toBe(4);
  });

  it.each([0, 1])('keep the 2:1 rate whichever harbor is listed first (%i)', (order) => {
    const state = emptyIsland();
    const harbors: Harbor[] = [
      { edge: coast(0, 1)[0]!, kind: 'any' },
      { edge: coast(5, 1)[0]!, kind: 'sheep' },
    ];
    state.board.harbors = order === 0 ? harbors : harbors.reverse();
    place(state, 0, coastCorner(0));
    place(state, 0, coastCorner(5), 'city');
    // The robber beside a harbor doesn't close it.
    state.robber = EDGES[harbors[0]!.edge]!.hexes[0]!;
    expect(supplyRates(state, 0)).toEqual(
      cards({ wood: 3, brick: 3, sheep: 2, wheat: 3, rock: 3 }),
    );
  });

  it('refuse a trade that is short, for the same resource, or for one the supply lacks', () => {
    const state = emptyIsland();
    give(state, 0, { wood: 4, brick: 3 });
    give(state, 1, { rock: 19 });
    const trade = (from: 'wood' | 'brick', want: 'wood' | 'sheep' | 'rock') =>
      refused(state, { player: 0, type: 'supplyTrade', give: from, want });
    expect(trade('brick', 'sheep')).toMatch(/need 4/);
    expect(trade('wood', 'wood')).toMatch(/different/);
    expect(trade('wood', 'rock')).toMatch(/no rock/);
  });
});

it('measures trails without crossing an opponent', () => {
  const state = emptyIsland();
  pave(state, 0, coast(0, 6));
  place(state, 1, coastCorner(1));
  expect(longestTrail(state.roads, state.buildings, 0)).toBe(4);
});
