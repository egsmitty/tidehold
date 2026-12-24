/** A quick, sensible player for all seats, used to see where a position is heading. */
import {
  type Action,
  COSTS,
  type DevCard,
  EDGES,
  type EdgeId,
  type GameState,
  HEXES,
  type PlayerId,
  RESOURCES,
  type Resource,
  type ResourceCounts,
  VERTICES,
  type VertexId,
  applyInPlace,
  canAfford,
  cornerIsOpen,
  countCards,
  emptyCounts,
  getLegalActions,
  playersToAct,
  roadSpots,
  robberSpots,
  supplyRates,
  tradingOver,
  touchesOwnRoad,
} from '../../engine/index.ts';
import { boardInfo } from '../boardInfo.ts';
import { evaluate } from '../evaluate.ts';

const MAX_BUILDS_PER_TURN = 6;

/** Gives up cards from the largest pile first, which keeps a varied hand. */
const evenDiscard = (hand: ResourceCounts, owed: number): ResourceCounts => {
  const cards = emptyCounts();
  for (let i = 0; i < owed; i++) {
    let largest: Resource = 'wood';
    for (const r of RESOURCES) if (hand[r] - cards[r] > hand[largest] - cards[largest]) largest = r;
    cards[largest] += 1;
  }
  return cards;
};

const boardPoints = (state: GameState): number[] => {
  const points = state.players.map(() => 0);
  for (const b of state.buildings) if (b) points[b.player]! += b.kind === 'city' ? 2 : 1;
  if (state.longestRoad !== null) points[state.longestRoad]! += 2;
  if (state.largestArmy !== null) points[state.largestArmy]! += 2;
  return points;
};

/** The hex that costs opponents the most production, counting leaders for more. */
const bestRobberHex = (state: GameState, player: PlayerId): number => {
  const { hexPips } = boardInfo(state.board);
  const points = boardPoints(state);
  let best = -1;
  let bestScore = -Infinity;
  for (const hex of robberSpots(state, player)) {
    let score = 0;
    for (const v of HEXES[hex]!.vertices) {
      const building = state.buildings[v];
      if (!building) continue;
      const harm = hexPips[hex]! * (building.kind === 'city' ? 2 : 1);
      score += building.player === player ? -3 * harm : harm * (1 + points[building.player]! / 3);
    }
    if (score > bestScore) {
      bestScore = score;
      best = hex;
    }
  }
  return best;
};

/** The best corner the player can settle right now, or -1. */
const bestSettlement = (state: GameState, player: PlayerId): VertexId => {
  const { spotValue } = boardInfo(state.board);
  let best = -1;
  for (let e = 0; e < EDGES.length; e++) {
    if (state.roads[e] !== player) continue;
    for (const v of EDGES[e]!.vertices)
      if ((best < 0 || spotValue[v]! > spotValue[best]!) && cornerIsOpen(state, v)) best = v;
  }
  return best;
};

const bestCity = (state: GameState, player: PlayerId): VertexId => {
  const { vertexPips } = boardInfo(state.board);
  let best = -1;
  state.buildings.forEach((b, v) => {
    if (b?.player !== player || b.kind !== 'settlement') return;
    if (best < 0 || vertexPips[v]! > vertexPips[best]!) best = v;
  });
  return best;
};

/** The road that gets closest to a good free corner, or -1 when none leads anywhere. */
const bestRoad = (state: GameState, player: PlayerId): EdgeId => {
  const { spotValue } = boardInfo(state.board);
  let best = -1;
  let bestValue = 0;
  for (const edge of roadSpots(state, player)) {
    let value = 0;
    for (const end of EDGES[edge]!.vertices) {
      if (touchesOwnRoad(state, player, end)) continue;
      const building = state.buildings[end];
      if (building) continue;
      if (cornerIsOpen(state, end)) value = Math.max(value, spotValue[end]!);
      for (const next of VERTICES[end]!.neighbors)
        if (cornerIsOpen(state, next)) value = Math.max(value, spotValue[next]! * 0.6);
    }
    if (value > bestValue) {
      bestValue = value;
      best = edge;
    }
  }
  return best;
};

/** A supply trade that gets the player nearer to `cost`, if spare cards can cover all of it. */
const tradeToward = (state: GameState, player: PlayerId, cost: ResourceCounts): Action | null => {
  if (tradingOver(state)) return null;
  const { hand } = state.players[player]!;
  let missing = 0;
  let want: Resource | null = null;
  for (const r of RESOURCES) {
    if (hand[r] >= cost[r]) continue;
    missing += cost[r] - hand[r];
    if (state.supply[r] > 0) want = r;
  }
  if (!want || missing > 2) return null;
  const rates = supplyRates(state, player);
  let covered = 0;
  let give: Resource | null = null;
  for (const r of RESOURCES) {
    const spare = Math.floor((hand[r] - cost[r]) / rates[r]);
    if (spare <= 0) continue;
    covered += spare;
    give ??= r;
  }
  return give && covered >= missing ? { player, type: 'supplyTrade', give, want } : null;
};

/** One development card worth playing now, other than a Knight. */
const cardMove = (state: GameState, player: PlayerId, goal: ResourceCounts): Action | null => {
  const own = state.players[player]!;
  const ready = (card: DevCard) => own.devCards[card] > own.boughtThisTurn[card];
  if (ready('harvest')) {
    const need = RESOURCES.flatMap((r) =>
      Array<Resource>(Math.max(0, goal[r] - own.hand[r])).fill(r),
    );
    const enough = need.every((r) => need.filter((x) => x === r).length <= state.supply[r]);
    if (need.length === 2 && enough) return { player, type: 'playHarvest', resources: need };
  }
  if (ready('monopoly')) {
    for (const resource of RESOURCES) {
      let taken = 0;
      state.players.forEach((p) => (taken += p === own ? 0 : p.hand[resource]));
      if (taken >= 4) return { player, type: 'playMonopoly', resource };
    }
  }
  if (ready('roadBuilder') && own.stock.roads > 1 && bestRoad(state, player) >= 0)
    return { player, type: 'playRoadBuilder' };
  return null;
};

/** City, then settlement, then a road toward the next corner, then a development card. */
const buildMove = (state: GameState, player: PlayerId): Action => {
  const { hand, stock } = state.players[player]!;
  const city = stock.cities > 0 ? bestCity(state, player) : -1;
  if (city >= 0 && canAfford(hand, COSTS.city)) return { player, type: 'buildCity', vertex: city };
  const spot = stock.settlements > 0 ? bestSettlement(state, player) : -1;
  if (spot >= 0 && canAfford(hand, COSTS.settlement))
    return { player, type: 'buildSettlement', vertex: spot };

  if (!state.devPlayedThisTurn) {
    const card = cardMove(state, player, spot >= 0 ? COSTS.settlement : COSTS.city);
    if (card) return card;
  }
  const trade =
    (city >= 0 && tradeToward(state, player, COSTS.city)) ||
    (spot >= 0 && tradeToward(state, player, COSTS.settlement));
  if (trade) return trade;

  if (spot < 0 && stock.roads > 0 && stock.settlements > 0 && canAfford(hand, COSTS.road)) {
    const edge = bestRoad(state, player);
    if (edge >= 0) return { player, type: 'buildRoad', edge };
  }
  if (state.deck.length > 0 && canAfford(hand, COSTS.devCard))
    return { player, type: 'buyDevCard' };
  return { player, type: 'endTurn' };
};

const isBlocked = (state: GameState, player: PlayerId): boolean =>
  HEXES[state.robber]!.vertices.some((v) => state.buildings[v]?.player === player);

/** Chooses for whoever is to act. Never offers trades: playouts are about tempo, not haggling. */
const quickMove = (state: GameState, builds: number): Action => {
  const { phase } = state;
  const player = playersToAct(phase, state.activePlayer)[0]!;
  switch (phase.kind) {
    case 'beforeRoll': {
      const { knight } = state.players[player]!.devCards;
      return knight > 0 && !state.devPlayedThisTurn && isBlocked(state, player)
        ? { player, type: 'playKnight' }
        : { player, type: 'roll' };
    }
    case 'discarding': {
      const cards = evenDiscard(state.players[player]!.hand, phase.owed[player]!);
      return { player, type: 'discard', cards };
    }
    case 'movingRobber':
      return { player, type: 'moveRobber', hex: bestRobberHex(state, player) };
    case 'stealing': {
      const points = boardPoints(state);
      const victim = phase.victims.reduce((a, b) =>
        points[b]! * 2 + countCards(state.players[b]!.hand) >
        points[a]! * 2 + countCards(state.players[a]!.hand)
          ? b
          : a,
      );
      return { player, type: 'steal', victim };
    }
    case 'tradePending':
      return player === phase.offerer
        ? { player, type: 'cancelTrade' }
        : { player, type: 'respondTrade', response: { kind: 'decline' } };
    case 'marketDay':
      return { player, type: 'passMarket' };
    case 'setupSettlement': {
      const { spotValue } = boardInfo(state.board);
      let vertex = -1;
      for (let v = 0; v < VERTICES.length; v++)
        if ((vertex < 0 || spotValue[v]! > spotValue[vertex]!) && cornerIsOpen(state, v))
          vertex = v;
      return { player, type: 'buildSettlement', vertex };
    }
    case 'setupRoad':
    case 'roadBuilding': {
      const best = bestRoad(state, player);
      const allowed =
        phase.kind === 'roadBuilding' || EDGES[best]?.vertices.includes(phase.settlement);
      return best >= 0 && allowed
        ? { player, type: 'buildRoad', edge: best }
        : getLegalActions(state, player)[0]!;
    }
    case 'actions':
      return builds < MAX_BUILDS_PER_TURN ? buildMove(state, player) : { player, type: 'endTurn' };
    case 'gameOver':
      throw new Error('The game is over');
  }
};

/** Plays on until turn number `last` begins, or to the end of the game. Changes `state`. */
export const playOut = (state: GameState, last: number): void => {
  let turn = state.turn;
  let builds = 0;
  while (state.phase.kind !== 'gameOver') {
    if (state.turn !== turn) {
      turn = state.turn;
      builds = 0;
      if (turn >= last) return;
    }
    const move = quickMove(state, builds);
    if (state.phase.kind === 'actions') builds++;
    const error = applyInPlace(state, move);
    if (error) throw new Error(`Playout made an illegal move (${move.type}): ${error.message}`);
  }
};

const scores = new Float64Array(4);

/**
 * Turns a position into a chance of winning for `player`, from 0 to 1, by comparing everyone's
 * evaluation. `spread` is how many evaluation points make a clear lead.
 */
export const winChance = (
  state: GameState,
  player: PlayerId,
  weights: Float64Array,
  spread: number,
): number => {
  if (state.phase.kind === 'gameOver') return state.phase.winner === player ? 1 : 0;
  const count = state.players.length;
  let best = -Infinity;
  for (let p = 0; p < count; p++) {
    scores[p] = evaluate(state, p, weights);
    best = Math.max(best, scores[p]!);
  }
  let total = 0;
  for (let p = 0; p < count; p++) total += Math.exp((scores[p]! - best) / spread);
  return Math.exp((scores[player]! - best) / spread) / total;
};
