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

export const touchesOwnRoad = (state: PublicState, player: PlayerId, vertex: VertexId): boolean =>
  VERTICES[vertex]!.edges.some((edge) => state.roads[edge] === player);

/** Whether the edge is empty and connects to the player's network. */
export const canPlaceRoad = (state: PublicState, player: PlayerId, edge: EdgeId): boolean =>
  state.roads[edge] === null &&
  EDGES[edge]!.vertices.some((vertex) => {
    const building = state.buildings[vertex];
    return building ? building.player === player : touchesOwnRoad(state, player, vertex);
  });

export const roadSpots = (state: PublicState, player: PlayerId): EdgeId[] =>
  EDGES.flatMap((_, edge) => (canPlaceRoad(state, player, edge) ? [edge] : []));

const visiblePoints = (state: PublicState, player: PlayerId) => {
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

export const visiblePointsOf = (state: PublicState, player: PlayerId): number => {
  const p = visiblePoints(state, player);
  return p.settlements + p.cities + p.longestRoad + p.largestArmy;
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
  let general = 4;
  const special = new Set<string>();
  for (const { edge, kind } of state.board.harbors) {
    if (!EDGES[edge]!.vertices.some((v) => state.buildings[v]?.player === player)) continue;
    if (kind === 'any') general = 3;
    else special.add(kind);
  }
  return Object.fromEntries(
    RESOURCES.map((r) => [r, special.has(r) ? 2 : general]),
  ) as ResourceCounts;
};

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
