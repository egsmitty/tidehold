import { describe, expect, it } from 'vitest';
import {
  canAfford,
  COSTS,
  EDGES,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  HEXES,
  nextInt,
  RESOURCES,
  VERTICES,
} from '../engine/index.ts';
import type {
  Action,
  GameEvent,
  GameState,
  PlayerId,
  ResourceCounts,
  TradeTerms,
} from '../engine/index.ts';
import { cards, emptyIsland, give, pave, place, run, setHex } from '../engine/testkit.ts';
import { createHeuristicBot } from './heuristic.ts';
import { createCardCounter } from './counting.ts';
import { FULL_STRENGTH, readPosition } from './position.ts';
import type { Position, Profile } from './position.ts';
import { Appraiser } from './trading.ts';
import type { BotDecision } from './types.ts';

/** A corner touching three hexes, so that it can produce. */
const cornerOf = (hex: number) =>
  HEXES[hex]!.vertices.find((v) => VERTICES[v]!.hexes.length === 3)!;

/**
 * Everyone has one settlement on their own hex. All five resources are produced somewhere, and
 * nobody has roads, so the only things worth collecting for are cities and development cards.
 */
const HOMES = [2, 7, 11, 18];
const table = (): GameState => {
  const state = emptyIsland();
  setHex(state, 2, 'forest', 6);
  setHex(state, 7, 'pasture', 8);
  setHex(state, 11, 'fields', 5);
  setHex(state, 18, 'mountains', 9);
  setHex(state, 0, 'hills', 4);
  HOMES.forEach((hex, player) => place(state, player, cornerOf(hex)));
  return state;
};

const terms = (giving: Partial<ResourceCounts>, wanting: Partial<ResourceCounts>): TradeTerms => ({
  give: cards(giving),
  want: cards(wanting),
});

/** A history that tells card counters exactly what everyone holds. */
const openHistory = (state: GameState): GameEvent[] => [
  { type: 'produced', gains: state.players.map((p) => ({ ...p.hand })), short: [] },
  { type: 'turnStarted', player: state.activePlayer, turn: state.turn },
];

const ask = (
  state: GameState,
  player: PlayerId,
  history: GameEvent[],
  profile: Partial<Profile> = {},
): BotDecision =>
  createHeuristicBot({ ...FULL_STRENGTH, counterChance: 0, ...profile }).decide({
    view: getPlayerView(state, player),
    history: getVisibleEvents(history, player),
    legal: getLegalActions(state, player),
    rng: { state: 1 },
    budget: { iterations: 0 },
  });

const positionOf = (state: GameState, player: PlayerId): Position =>
  readPosition(
    {
      view: getPlayerView(state, player),
      history: getVisibleEvents(openHistory(state), player),
      legal: getLegalActions(state, player),
      rng: { state: 1 },
      budget: { iterations: 0 },
    },
    FULL_STRENGTH,
    createCardCounter(),
  );

/** Player 0 offers; player 1 answers. */
const answer = (state: GameState, offer: TradeTerms, profile: Partial<Profile> = {}) => {
  const history = openHistory(state);
  const next = run(state, { player: 0, type: 'offerTrade', terms: offer });
  const { action, explanation } = ask(next.state, 1, [...history, ...next.events], profile);
  if (action.type !== 'respondTrade') throw new Error('Expected an answer');
  return { response: action.response, reason: explanation![0]!.label };
};

/** Raises a player's visible points with settlements and cities far from the others. */
const addPoints = (state: GameState, player: PlayerId, points: number) => {
  let left = points;
  for (let v = 0; v < VERTICES.length && left > 0; v++) {
    if (state.buildings[v] || VERTICES[v]!.neighbors.some((n) => state.buildings[n])) continue;
    if (VERTICES[v]!.hexes.some((hex) => state.board.hexes[hex]!.number !== null)) continue;
    const size = left >= 2 && state.players[player]!.stock.cities > 0 ? 2 : 1;
    place(state, player, v, size === 2 ? 'city' : 'settlement');
    left -= size;
  }
  expect(left).toBe(0);
};

const unlockingOffer = terms({ rock: 1 }, { sheep: 1 });

/** Player 1 needs one rock for a city and has sheep to spare. */
const cityWaiting = (): GameState => {
  const state = table();
  give(state, 0, { rock: 1, wood: 2 });
  give(state, 1, { wheat: 2, rock: 2, sheep: 2 });
  return state;
};

describe('answering offers', () => {
  it('accepts a card that completes a city', () => {
    expect(answer(cityWaiting(), unlockingOffer)).toEqual({
      response: { kind: 'accept' },
      reason: 'trade:accept-unlocks-build',
    });
  });

  it('refuses the same deal from a player two points from winning', () => {
    const state = cityWaiting();
    addPoints(state, 0, 7);
    expect(answer(state, unlockingOffer)).toEqual({
      response: { kind: 'decline' },
      reason: 'trade:decline-close-to-winning',
    });
  });

  it('gets pickier as the partner gets ahead', () => {
    const deal = (points: number) => {
      const state = table();
      give(state, 0, { wood: 2, wheat: 1 });
      give(state, 1, { sheep: 3, wood: 1 });
      addPoints(state, 0, points);
      return answer(state, terms({ wheat: 1 }, { sheep: 1 })).response.kind;
    };
    expect(deal(0)).toBe('accept');
    expect(deal(6)).toBe('decline');
  });

  it('refuses a deal no better than its own harbor', () => {
    const state = cityWaiting();
    const offer = terms({ rock: 1 }, { sheep: 2 });
    expect(answer(state, offer).response.kind).toBe('accept');

    const edge = VERTICES[cornerOf(HOMES[1]!)]!.edges[0]!;
    state.board = { ...state.board, harbors: [{ edge, kind: 'sheep' }] };
    expect(answer(state, offer)).toEqual({
      response: { kind: 'decline' },
      reason: 'trade:decline-not-interested',
    });
  });

  it('refuses to break up a finished city, and does not reveal cards it lacks', () => {
    const state = table();
    give(state, 0, { wood: 1, brick: 1 });
    give(state, 1, { wheat: 2, rock: 3 });
    expect(answer(state, terms({ wood: 1 }, { rock: 1 })).response.kind).toBe('decline');
    expect(answer(state, terms({ wood: 1 }, { brick: 1 }))).toEqual({
      response: { kind: 'decline' },
      reason: 'trade:decline-not-interested',
    });
  });

  it('gives the same reason for every refusal, whether or not it holds the card', () => {
    const reasons = new Set<string>();
    for (const wheat of [0, 1, 2])
      for (const rock of [0, 1, 3])
        for (const giving of [{ wood: 1 }, { sheep: 1 }, { brick: 2 }]) {
          const state = table();
          give(state, 0, { wood: 1, sheep: 1, brick: 2 });
          give(state, 1, { wheat, rock });
          const { response, reason } = answer(state, terms(giving, { rock: 1 }));
          if (response.kind === 'decline') reasons.add(reason);
        }
    expect([...reasons]).toEqual(['trade:decline-not-interested']);
  });

  /**
   * If a swap and its exact reverse always cancel out, no chain of trades can look good at every step
   * and still leave the bot with fewer cards for nothing.
   */
  it('cannot be milked: undoing a trade is worth exactly what the trade cost', () => {
    const rng = { state: 5 };
    const few = () => cards(Object.fromEntries(RESOURCES.map((r) => [r, nextInt(rng, 5)])));
    let brokeUpBuilds = 0;
    for (let i = 0; i < 1500; i++) {
      const state = table();
      give(state, 1, few());
      const before = state.players[1]!.hand;
      const [gives, gets] = [few(), few()];
      if (!canAfford(before, gives)) continue;
      const after = cards(
        Object.fromEntries(RESOURCES.map((r) => [r, before[r] - gives[r] + gets[r]])),
      );
      const judge = (hand: ResourceCounts) => {
        const now = { ...state, players: state.players.map((p, id) => (id ? { ...p, hand } : p)) };
        return new Appraiser(positionOf(now, 1));
      };
      const there = judge(before).own(1, gives, gets);
      const back = judge(after).own(1, gets, gives);
      expect(there + back).toBeCloseTo(0, 6);
      if (canAfford(before, COSTS.city) && !canAfford(after, COSTS.city)) brokeUpBuilds++;
    }
    expect(brokeUpBuilds).toBeGreaterThan(5);
  });

  it('counters a near miss with a different, legal deal on the same subject', () => {
    const state = table();
    give(state, 0, { rock: 1, wood: 3 });
    give(state, 1, { wheat: 2, rock: 2, sheep: 2 });
    const original = terms({ wood: 1 }, { sheep: 1 });
    const { response, reason } = answer(state, original, { counterChance: 1 });
    expect(reason).toBe('trade:counter');
    if (response.kind !== 'counter') throw new Error('Expected a counter');
    expect(response.terms).not.toEqual(original);
    expect(response.terms.want.sheep).toBeGreaterThan(0);
    expect(response.terms.give.rock).toBe(1);

    const pending = run(state, { player: 0, type: 'offerTrade', terms: original }).state;
    run(pending, { player: 1, type: 'respondTrade', response });
  });
});

describe('making offers', () => {
  /** Player 0 is one rock short of a city; player 3 has rock and wants sheep. */
  const oneRockShort = (): GameState => {
    const state = table();
    give(state, 0, { wheat: 2, rock: 2, sheep: 3 });
    give(state, 3, { rock: 4, wheat: 1 });
    give(state, 1, { wood: 2 });
    return state;
  };
  const offerFrom = (state: GameState, history = openHistory(state)) => {
    const { action, explanation } = ask(state, 0, history);
    return { action, reason: explanation![0]!.label };
  };

  it('asks for the card it needs, giving what it can spare', () => {
    const { action, reason } = offerFrom(oneRockShort());
    if (action.type !== 'offerTrade') throw new Error(`Expected an offer, got ${action.type}`);
    expect(action.terms.want).toEqual(cards({ rock: 1 }));
    expect(action.terms.give.sheep).toBeGreaterThan(0);
    expect(reason).toBe('trade:offer-for-city');
  });

  it('does not ask for cards that card counting says nobody holds', () => {
    const state = oneRockShort();
    give(state, 3, { rock: -4, wood: 4 });
    const { action } = offerFrom(state);
    if (action.type === 'offerTrade') expect(action.terms.want.rock).toBe(0);
  });

  it('makes nothing of a sole partner who is about to win', () => {
    const state = oneRockShort();
    addPoints(state, 3, 7);
    const { action } = offerFrom(state);
    if (action.type === 'offerTrade') expect(action.terms.want.rock).toBe(0);
  });

  it('never repeats an offer and stops after two', () => {
    let state = oneRockShort();
    const history = openHistory(state);
    const offers: string[] = [];
    for (let i = 0; i < 6; i++) {
      const { action } = ask(state, 0, history);
      if (action.type !== 'offerTrade') break;
      offers.push(JSON.stringify(action.terms));
      const refusals = [1, 2, 3].map((player): Action => ({
        player,
        type: 'respondTrade',
        response: { kind: 'decline' },
      }));
      const next = run(state, action, ...refusals, { player: 0, type: 'cancelTrade' });
      state = next.state;
      history.push(...next.events);
    }
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.length).toBeLessThanOrEqual(2);
    expect(new Set(offers).size).toBe(offers.length);
  });
});

describe('choosing between answers', () => {
  const answered = (points: [number, number]) => {
    const state = table();
    give(state, 0, { wheat: 2, rock: 2, sheep: 3 });
    // The same hands and, with the hexes below, nothing to choose between them but points.
    give(state, 2, { rock: 1 });
    give(state, 3, { rock: 1 });
    addPoints(state, 2, points[0]);
    addPoints(state, 3, points[1]);
    const history = openHistory(state);
    const next = run(
      state,
      { player: 0, type: 'offerTrade', terms: terms({ sheep: 1 }, { rock: 1 }) },
      { player: 1, type: 'respondTrade', response: { kind: 'decline' } },
      { player: 2, type: 'respondTrade', response: { kind: 'accept' } },
      { player: 3, type: 'respondTrade', response: { kind: 'accept' } },
    );
    return ask(next.state, 0, [...history, ...next.events]).action;
  };

  it('trades with whoever is further from winning', () => {
    expect(answered([5, 0])).toEqual({ player: 0, type: 'completeTrade', partner: 3 });
    expect(answered([0, 5])).toEqual({ player: 0, type: 'completeTrade', partner: 2 });
  });

  it('cancels rather than complete a deal with near-winners', () => {
    expect(answered([7, 7])).toEqual({ player: 0, type: 'cancelTrade' });
  });
});

it('uses the road network when deciding what an offer could unlock', () => {
  const state = table();
  // Two roads out from home reach a corner that is open for a settlement.
  const home = cornerOf(HOMES[0]!);
  const first = VERTICES[home]!.edges[0]!;
  const middle = EDGES[first]!.vertices.find((v) => v !== home)!;
  const second = VERTICES[middle]!.edges.find((e) => e !== first)!;
  pave(state, 0, [first, second]);
  // Our spare wheat finishes a city for player 1, whose brick finishes our settlement.
  give(state, 0, { wood: 1, sheep: 1, wheat: 2 });
  give(state, 1, { brick: 1, wheat: 1, rock: 3 });
  const { action, explanation } = ask(state, 0, openHistory(state));
  if (action.type !== 'offerTrade') throw new Error(`Expected an offer, got ${action.type}`);
  expect(action.terms.want.brick).toBe(1);
  expect(explanation![0]!.label).toBe('trade:offer-for-settlement');
});

describe('open requests', () => {
  const request = terms({}, { rock: 1 });
  /** Player 1 has rock to spare and needs one sheep for a development card. */
  const spareRock = (mine: Partial<ResourceCounts>): GameState => {
    const state = table();
    give(state, 0, mine);
    give(state, 1, { rock: 3, wheat: 1 });
    return state;
  };

  it('names a price the asker can pay', () => {
    const state = spareRock({ sheep: 2, wood: 1 });
    const { response } = answer(state, request);
    if (response.kind !== 'counter') throw new Error(`Expected a price, got ${response.kind}`);
    expect(response.terms.want).toEqual(cards({ rock: 1 }));
    // It needs a sheep, and may haggle, but only for cards the asker holds.
    expect(response.terms.give.sheep).toBeGreaterThan(0);
    expect(canAfford(state.players[0]!.hand, response.terms.give)).toBe(true);
  });

  it('declines when it has none, or when the asker is about to win', () => {
    const none = table();
    give(none, 0, { sheep: 2 });
    give(none, 1, { wheat: 2 });
    expect(answer(none, request).response.kind).toBe('decline');
    const leader = spareRock({ sheep: 2 });
    addPoints(leader, 0, 7);
    expect(answer(leader, request).response.kind).toBe('decline');
  });

  it('declines the same way whether it lacks the card or wants to keep it', () => {
    const none = table();
    give(none, 0, { brick: 1 });
    give(none, 1, { wheat: 3 });
    const keeps = table();
    give(keeps, 0, { brick: 1 });
    give(keeps, 1, { rock: 3, wheat: 2 });
    expect(answer(keeps, request)).toEqual(answer(none, request));
  });
});
