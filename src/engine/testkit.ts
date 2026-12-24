/** Helpers for building exact positions in tests. */
import { expect } from 'vitest';
import {
  type Action,
  COAST,
  type DevCounts,
  EDGES,
  type GameConfig,
  type GameEvent,
  type GameState,
  HEXES,
  RESOURCES,
  type ResourceCounts,
  type Terrain,
  VERTICES,
  applyAction,
  createGame,
  emptyCounts,
  longestTrail,
} from './index.ts';

export const CONFIG: GameConfig = {
  playerCount: 4,
  boardType: 'randomAll',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
};

export const cards = (part: Partial<ResourceCounts>): ResourceCounts => ({
  ...emptyCounts(),
  ...part,
});

/**
 * An empty island in player 0's action phase. Every hex is a number-less desert until a test
 * calls `setHex`, so nothing happens by accident. The robber sits on hex 0.
 */
export const emptyIsland = (config: Partial<GameConfig> = {}): GameState => {
  const { state } = createGame({ ...CONFIG, ...config }, 'test');
  return {
    ...state,
    board: { hexes: HEXES.map(() => ({ terrain: 'desert', number: null })), harbors: [] },
    robber: 0,
    phase: { kind: 'actions' },
    turn: 1,
    dice: [1, 2],
    startingPlayer: 0,
    activePlayer: 0,
  };
};

export const setHex = (state: GameState, hex: number, terrain: Terrain, number: number) => {
  state.board.hexes[hex] = { terrain, number };
};

export const give = (state: GameState, player: number, part: Partial<ResourceCounts>) => {
  for (const r of RESOURCES) {
    state.players[player]!.hand[r] += part[r] ?? 0;
    state.supply[r] -= part[r] ?? 0;
  }
};

export const giveCards = (state: GameState, player: number, part: Partial<DevCounts>) => {
  for (const [card, count] of Object.entries(part) as [keyof DevCounts, number][]) {
    state.players[player]!.devCards[card] += count;
    for (let i = 0; i < count; i++) state.deck.splice(state.deck.indexOf(card), 1);
  }
};

export const place = (
  state: GameState,
  player: number,
  vertex: number,
  kind: 'settlement' | 'city' = 'settlement',
) => {
  state.buildings[vertex] = { player, kind };
  state.players[player]!.stock[kind === 'city' ? 'cities' : 'settlements'] -= 1;
};

export const pave = (state: GameState, player: number, edges: readonly number[]) => {
  for (const edge of edges) {
    expect(state.roads[edge]).toBeNull();
    state.roads[edge] = player;
    state.players[player]!.stock.roads -= 1;
  }
  state.players[player]!.roadLength = longestTrail(state.roads, state.buildings, player);
};

/** Applies actions that must all be legal. */
export const run = (start: GameState, ...actions: Action[]) => {
  let state = start;
  const events: GameEvent[] = [];
  for (const action of actions) {
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`${action.type}: ${result.error.message}`);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
};

/** Applies an action that must be refused, and returns the reason. */
export const refused = (state: GameState, action: Action): string => {
  const result = applyAction(state, action);
  if (result.ok) throw new Error(`${action.type} should have been refused`);
  return result.error.message;
};

/** The corner shared by coast edges i and i + 1. */
export const coastCorner = (i: number): number => {
  const next = EDGES[COAST[(i + 1) % 30]!]!.vertices;
  return EDGES[COAST[i % 30]!]!.vertices.find((v) => next.includes(v))!;
};

export const coast = (from: number, length: number): number[] =>
  Array.from({ length }, (_, i) => COAST[(from + i) % 30]!);

/** The edge leading inland from a corner on the coast, if it has one. */
export const inlandEdge = (vertex: number): number | undefined =>
  VERTICES[vertex]!.edges.find((e) => EDGES[e]!.hexes.length === 2);

/** Tries generator states until the next roll gives this total. */
export const rigRoll = (state: GameState, total: number): GameState => {
  for (let rng = 0; rng < 10_000; rng++) {
    const rigged: GameState = { ...state, rng, phase: { kind: 'beforeRoll' }, dice: null };
    const { events } = run(rigged, { player: state.activePlayer, type: 'roll' });
    const rolled = events.find((e) => e.type === 'rolled')!;
    if (rolled.dice[0] + rolled.dice[1] === total) return rigged;
  }
  throw new Error(`Could not roll ${total}`);
};
