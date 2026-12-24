/** Questions about a position. Nothing here changes state. */
import { AWARD_POINTS, countCards } from './constants.ts';
import { EDGES, HEXES, VERTICES } from './geometry.ts';
import {
  type EdgeId,
  type GameState,
  type HexId,
  type Phase,
  type PlayerId,
  type PointBreakdown,
  type PublicState,
  RESOURCES,
  type ResourceCounts,
  type VertexId,
} from './types.ts';

/** Who the game is waiting for. Empty once the game is over. */
export const playersToAct = (phase: Phase, activePlayer: PlayerId): PlayerId[] => {
  switch (phase.kind) {
    case 'gameOver':
      return [];
    case 'discarding':
      return phase.owed.flatMap((owed, player) => (owed > 0 ? [player] : []));
    case 'tradePending': {
      const undecided = phase.responses.flatMap((response, player) =>
        response === null && player !== phase.offerer ? [player] : [],
      );
      return undecided.length > 0 ? undecided : [phase.offerer];
    }
    case 'marketDay':
      return [phase.queue[0]!];
    default:
      return [activePlayer];
  }
};

/** The distance rule: this corner and all its neighbors are free. */
export const cornerIsOpen = (state: PublicState, vertex: VertexId): boolean =>
  state.buildings[vertex] === null &&
  VERTICES[vertex]!.neighbors.every((other) => state.buildings[other] === null);

export const touchesOwnRoad = (state: PublicState, player: PlayerId, vertex: VertexId): boolean => {
  for (const edge of VERTICES[vertex]!.edges) if (state.roads[edge] === player) return true;
  return false;
};

/** Whether the edge is empty and connects to the player's network. */
export const canPlaceRoad = (state: PublicState, player: PlayerId, edge: EdgeId): boolean => {
  if (state.roads[edge] !== null) return false;
  for (const vertex of EDGES[edge]!.vertices) {
    const building = state.buildings[vertex];
    if (building ? building.player === player : touchesOwnRoad(state, player, vertex)) return true;
  }
  return false;
};

export const roadSpots = (state: PublicState, player: PlayerId): EdgeId[] => {
  const spots: EdgeId[] = [];
  for (let edge = 0; edge < EDGES.length; edge++)
    if (canPlaceRoad(state, player, edge)) spots.push(edge);
  return spots;
};

/** Where the points come from that everyone can see. */
export const visiblePoints = (state: PublicState, player: PlayerId) => {
  let settlements = 0;
  let cities = 0;
  for (const building of state.buildings) {
    if (building?.player !== player) continue;
    if (building.kind === 'city') cities += 2;
    else settlements += 1;
  }
  return {
    settlements,
    cities,
    longestRoad: state.longestRoad === player ? AWARD_POINTS : 0,
    largestArmy: state.largestArmy === player ? AWARD_POINTS : 0,
  };
};

/** The same total without building a breakdown: this runs after every action. */
export const visiblePointsOf = (state: PublicState, player: PlayerId): number => {
  let points = 0;
  for (const building of state.buildings)
    if (building?.player === player) points += building.kind === 'city' ? 2 : 1;
  if (state.longestRoad === player) points += AWARD_POINTS;
  if (state.largestArmy === player) points += AWARD_POINTS;
  return points;
};

export const pointsOf = (state: GameState, player: PlayerId): PointBreakdown => {
  const victoryCards = state.players[player]!.devCards.victoryPoint;
  return {
    ...visiblePoints(state, player),
    victoryCards,
    total: visiblePointsOf(state, player) + victoryCards,
  };
};

/** How many cards of each resource the player must give the supply for one other card. */
export const supplyRates = (state: PublicState, player: PlayerId): ResourceCounts => {
  const rates: ResourceCounts = { wood: 4, brick: 4, sheep: 4, wheat: 4, rock: 4 };
  for (const { edge, kind } of state.board.harbors) {
    const [a, b] = EDGES[edge]!.vertices;
    if (state.buildings[a]?.player !== player && state.buildings[b]?.player !== player) continue;
    if (kind === 'any') for (const r of RESOURCES) rates[r] = Math.min(rates[r], 3);
    else rates[kind] = 2;
  }
  return rates;
};

/** House rule: why this turn's trading is over, or null while it is open. */
export const tradingOver = (state: PublicState): string | null =>
  state.config.houseRules.tradeFirst && state.builtThisTurn
    ? 'House rule: no more trading this turn once you have built or bought something.'
    : null;

/** Hexes the robber may move to, including the friendly robber house rule. */
export const robberSpots = (state: PublicState, player: PlayerId): HexId[] => {
  const others = HEXES.flatMap((_, hex) => (hex === state.robber ? [] : [hex]));
  if (!state.config.houseRules.friendlyRobber) return others;

  const isProtected = (owner: PlayerId) => owner !== player && visiblePointsOf(state, owner) <= 2;
  const allowed = others.filter((hex) =>
    HEXES[hex]!.vertices.every((v) => {
      const building = state.buildings[v];
      return !building || !isProtected(building.player);
    }),
  );
  return allowed.length > 0 ? allowed : others;
};

/** Opponents with a building on the hex and at least one card. */
export const robberVictims = (state: GameState, thief: PlayerId, hex: HexId): PlayerId[] => {
  const owners = new Set(HEXES[hex]!.vertices.map((v) => state.buildings[v]?.player));
  return state.players.flatMap((player, id) =>
    id !== thief && owners.has(id) && countCards(player.hand) > 0 ? [id] : [],
  );
};
