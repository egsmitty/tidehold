import { describe, expect, it } from 'vitest';
import {
  type GameState,
  HEXES,
  VERTICES,
  countCards,
  createGame,
  playersToAct,
  robberSpots,
  getLegalActions,
} from './index.ts';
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
  setHex,
} from './testkit.ts';

const rules = (part: Partial<typeof CONFIG.houseRules>) => ({
  houseRules: { ...CONFIG.houseRules, ...part },
});

const corners = HEXES[9]!.vertices;

describe('friendly robber', () => {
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

  it('protects at exactly 2 points and stops at 3', () => {
    const state = emptyIsland(rules({ friendlyRobber: true }));
    place(state, 1, corners[0]!);
    place(state, 1, coastCorner(0));
    expect(robberSpots(state, 0)).not.toContain(9);
    place(state, 1, coastCorner(4));
    expect(robberSpots(state, 0)).toContain(9);
  });

  it('is ignored when it would leave no hex', () => {
    // Three opponents with 2 points each can't touch 18 hexes unless buildings are packed in, so
    // the corners are simply assigned here, each to an opponent who keeps 2 points or fewer.
    const state = emptyIsland(rules({ friendlyRobber: true }));
    const uncovered = new Set(HEXES.map((_, hex) => hex).filter((hex) => hex !== state.robber));
    let placed = 0;
    while (uncovered.size > 0) {
      const reach = VERTICES.map((v) => v.hexes.filter((h) => uncovered.has(h)).length);
      const vertex = reach.indexOf(Math.max(...reach));
      VERTICES[vertex]!.hexes.forEach((h) => uncovered.delete(h));
      state.buildings[vertex] = { player: 1 + Math.floor(placed++ / 2), kind: 'settlement' };
    }
    expect(robberSpots(state, 0)).toEqual(HEXES.map((_, hex) => hex).filter((h) => h !== 0));
    // Free up one hex and the rule applies again.
    HEXES[18]!.vertices.forEach((v) => (state.buildings[v] = null));
    expect(robberSpots(state, 0)).toContain(18);
    expect(robberSpots(state, 0).length).toBeLessThan(18);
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

  it('holds each of the 36 results once', () => {
    const { state } = createGame({ ...CONFIG, ...rules({ eventDeck: true }) }, 'all');
    const dice = state.eventDeck.map((card) => {
      const start: GameState = {
        ...state,
        eventDeck: [0, 1, 2, 3, 4, 5, 6, 7, card],
        phase: { kind: 'beforeRoll' },
      };
      return run(start, { player: state.activePlayer, type: 'roll' }).state.dice!.join();
    });
    const faces = [1, 2, 3, 4, 5, 6];
    expect(dice.sort()).toEqual(faces.flatMap((a) => faces.map((b) => `${a},${b}`)));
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

  it('starts with whoever rolled and goes round the table', () => {
    const state = { ...emptyIsland(rules({ marketDay: true })), activePlayer: 2 };
    const market = run(rigRoll(state, 12), { player: 2, type: 'roll' }).state;
    expect(market.phase).toEqual({ kind: 'marketDay', queue: [2, 3, 0, 1] });
  });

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

  it('opens after the 12 has produced', () => {
    const state = emptyIsland(rules({ marketDay: true }));
    setHex(state, 9, 'forest', 12);
    place(state, 0, corners[0]!, 'city');
    const { state: after, events } = run(rigRoll(state, 12), { player: 0, type: 'roll' });
    expect(after.players[0]!.hand.wood).toBe(2);
    expect(after.phase.kind).toBe('marketDay');
    expect(events.map((e) => e.type)).toEqual(['rolled', 'produced', 'marketOpened']);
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

describe('trade first, then build', () => {
  const open = (on: boolean) => {
    const state = emptyIsland(rules({ tradeFirst: on }));
    state.phase = { kind: 'actions' };
    give(state, 0, { wood: 8, sheep: 1, wheat: 1, rock: 1 });
    return state;
  };
  const supply = { player: 0, type: 'supplyTrade', give: 'wood', want: 'brick' } as const;
  const offer = {
    player: 0,
    type: 'offerTrade',
    terms: { give: cards({ wood: 1 }), want: cards({ rock: 1 }) },
  } as const;

  it('ends all trading for the turn with the first thing you pay for', () => {
    const traded = run(open(true), supply).state;
    expect(traded.builtThisTurn).toBe(false);
    const bought = run(traded, { player: 0, type: 'buyDevCard' }).state;
    expect(refused(bought, supply)).toContain('no more trading');
    expect(refused(bought, offer)).toContain('no more trading');
    expect(getLegalActions(bought, 0).some(({ type }) => type === 'supplyTrade')).toBe(false);
    // The next player starts afresh.
    expect(run(bought, { player: 0, type: 'endTurn' }).state.builtThisTurn).toBe(false);
  });

  it('changes nothing when it is off', () => {
    const bought = run(open(false), { player: 0, type: 'buyDevCard' }).state;
    expect(run(bought, supply).state.players[0]!.hand.brick).toBe(1);
  });
});
