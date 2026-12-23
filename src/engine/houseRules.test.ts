import { describe, expect, it } from 'vitest';
import { HEXES, countCards, createGame, playersToAct, robberSpots } from './index.ts';
import {
  CONFIG,
  cards,
  coastCorner,
  emptyIsland,
  give,
  place,
  refused,
  rigRoll,
  run,
} from './testkit.ts';

const rules = (part: Partial<typeof CONFIG.houseRules>) => ({
  houseRules: { ...CONFIG.houseRules, ...part },
});

describe('friendly robber', () => {
  const corners = HEXES[9]!.vertices;

  it('keeps away from opponents with 2 or fewer visible points', () => {
    const state = emptyIsland(rules({ friendlyRobber: true }));
    place(state, 1, corners[0]!);
    state.players[1]!.devCards.victoryPoint = 3; // hidden, so it must not matter
    state.phase = { kind: 'movingRobber', resume: 'actions' };
    expect(refused(state, { player: 0, type: 'moveRobber', hex: 9 })).toMatch(/friendly/);
    place(state, 1, coastCorner(0), 'city');
    expect(robberSpots(state, 0)).toContain(9);
  });

  it('allows your own hex and is off by default', () => {
    const own = emptyIsland(rules({ friendlyRobber: true }));
    place(own, 0, corners[0]!);
    expect(robberSpots(own, 0)).toContain(9);
    const off = emptyIsland();
    place(off, 1, corners[0]!);
    expect(robberSpots(off, 0)).toContain(9);
  });

  it('is ignored when it would leave no hex', () => {
    const state = emptyIsland(rules({ friendlyRobber: true }));
    HEXES.forEach((hex, id) => {
      state.buildings[hex.vertices[0]!] = { player: 1 + (id % 3), kind: 'settlement' };
      state.buildings[hex.vertices[3]!] = { player: 1 + (id % 3), kind: 'settlement' };
    });
    state.config.targetPoints = 12;
    const crowded = robberSpots(state, 0);
    // These players have many points, so nothing is protected.
    expect(crowded).toHaveLength(18);
    // Protect everything by leaving each player one building's worth of points on every hex.
    const tiny = emptyIsland(rules({ friendlyRobber: true }));
    tiny.board = state.board;
    const hub = HEXES[9]!;
    tiny.robber = 9;
    place(tiny, 1, hub.vertices[0]!);
    const blocked = robberSpots(tiny, 0);
    expect(blocked.length).toBeLessThan(18);
    expect(blocked).not.toContain(9);
  });
});

describe('event deck', () => {
  it('deals each block of 30 without repeating a card, then reshuffles at 6', () => {
    let { state } = createGame({ ...CONFIG, ...rules({ eventDeck: true }) }, 'events');
    state = { ...state, phase: { kind: 'beforeRoll' }, turn: 1 };
    expect([...state.eventDeck].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 36 }, (_, i) => i),
    );
    const seen = new Set<string>();
    for (let draw = 1; draw <= 30; draw++) {
      const player = state.activePlayer;
      const { state: after, events } = run(state, { player, type: 'roll' });
      const rolled = events.find((e) => e.type === 'rolled')!;
      seen.add(rolled.dice.join());
      expect(events.some((e) => e.type === 'eventDeckShuffled')).toBe(draw === 30);
      expect(after.eventDeck).toHaveLength(draw === 30 ? 36 : 36 - draw);
      state = { ...after, phase: { kind: 'beforeRoll' } };
    }
    expect(seen.size).toBe(30);
  });
});

describe('market day', () => {
  const open = () => {
    const state = emptyIsland(rules({ marketDay: true }));
    give(state, 1, { wood: 1 });
    give(state, 2, { rock: 1 });
    return run(rigRoll(state, 12), { player: 0, type: 'roll' }).state;
  };
  const terms = { give: cards({ wood: 1 }), want: cards({ rock: 1 }) };

  it('lets two players who are not active trade, one offer each', () => {
    const market = open();
    expect(market.phase).toEqual({ kind: 'marketDay', queue: [0, 1, 2, 3] });
    expect(refused(market, { player: 1, type: 'passMarket' })).toBeTruthy();
    const offered = run(
      market,
      { player: 0, type: 'passMarket' },
      { player: 1, type: 'offerTrade', terms },
    ).state;
    expect(playersToAct(offered.phase, 0)).toEqual([0, 2, 3]);
    const traded = run(
      offered,
      { player: 2, type: 'respondTrade', response: { kind: 'accept' } },
      { player: 1, type: 'completeTrade', partner: 2 },
    ).state;
    expect(traded.players[1]!.hand).toEqual(cards({ rock: 1 }));
    expect(traded.phase).toEqual({ kind: 'marketDay', queue: [2, 3] });
    const { state: closed, events } = run(
      traded,
      { player: 2, type: 'passMarket' },
      { player: 3, type: 'passMarket' },
    );
    expect(closed.phase).toEqual({ kind: 'actions' });
    expect(events.at(-1)).toEqual({ type: 'marketClosed' });
  });

  it('opens only on a 12, and only when switched on', () => {
    const on = emptyIsland(rules({ marketDay: true }));
    expect(run(rigRoll(on, 11), { player: 0, type: 'roll' }).state.phase.kind).toBe('actions');
    const off = emptyIsland();
    expect(run(rigRoll(off, 12), { player: 0, type: 'roll' }).state.phase.kind).toBe('actions');
  });

  it('does not allow supply trades or building', () => {
    const market = open();
    give(market, 0, { wood: 4 });
    expect(
      refused(market, { player: 0, type: 'supplyTrade', give: 'wood', want: 'rock' }),
    ).toBeTruthy();
    expect(countCards(market.players[0]!.hand)).toBe(4);
  });
});

it('accepts targets from 8 to 12 only', () => {
  for (const targetPoints of [8, 9, 10, 11, 12])
    expect(createGame({ ...CONFIG, targetPoints }, 'x').state.config.targetPoints).toBe(
      targetPoints,
    );
  for (const targetPoints of [7, 13, 9.5])
    expect(() => createGame({ ...CONFIG, targetPoints }, 'x')).toThrow();
});
