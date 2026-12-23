import { COSTS, EDGES, RESOURCES, VERTICES } from '../engine/index.ts';
import type { GameState, PlayerId, ResourceCounts } from '../engine/index.ts';
import { ANY_HARBOR, boardInfo } from './boardInfo.ts';
import { blendWeights, FEATURE_LABELS, FEATURES } from './weights.ts';
import type { FeatureName, Weights } from './weights.ts';

/**
 * The evaluation function: how good does this position look for one player?
 *
 * It measures a list of features and adds them up with weights. Search calls it very often, so
 * it writes into arrays that are reused between calls instead of creating objects.
 */

const R = RESOURCES.length;
const index = Object.fromEntries(FEATURES.map((name, i) => [name, i])) as Record<
  FeatureName,
  number
>;
const FIRST_PIPS = index.woodPips;

const features = new Float64Array(FEATURES.length);
const resourcePips = new Float64Array(R);
const distance = new Int8Array(VERTICES.length);
const queue = new Int8Array(VERTICES.length);
const playerPips = new Float64Array(4);
const playerPoints = new Float64Array(4);

/** Diminishing returns: the first pips matter most. Sized for the richest custom board. */
const VARIETY = Float64Array.from({ length: 256 }, (_, pips) => 1 - Math.exp(-pips / 3));
/** A spot one more road away is worth this much less. */
const DISTANCE_DISCOUNT = [1, 0.6, 0.36, 0.2];
const MAX_DISTANCE = 3;
/** The best open spot counts fully, the next ones less: only one can be settled at a time. */
const SPOT_SHARES = [1, 0.4, 0.2];
/** A card that could be had by trading with the supply counts as this much of a card. */
const TRADEABLE = 0.3;
/** Average Victory Points hidden in one unplayed development card. */
export const HIDDEN_POINTS = 5 / 25;

const COST = Object.fromEntries(
  Object.entries(COSTS).map(([name, cost]) => [name, RESOURCES.map((r) => cost[r])]),
) as Record<keyof typeof COSTS, number[]>;
const SETTLEMENT_WITH_ROADS = [0, 1, 2, 3].map((roads) =>
  COST.settlement.map((n, i) => n + roads * COST.road[i]!),
);

/** What a player could do with cards: everything the value of a hand depends on. */
export interface HandPlan {
  /** Roads still needed to reach the nearest open spot, or -1 when there is none to settle. */
  roadsToSpot: number;
  canUpgrade: boolean;
  canBuyCard: boolean;
  /** Cards the supply asks for one other card: 2, 3 or 4 for each resource. */
  rates: Int8Array;
  /** Pips this player collects of each resource. */
  pips: Float64Array;
}

const scratchPlan: HandPlan = {
  roadsToSpot: -1,
  canUpgrade: false,
  canBuyCard: false,
  rates: new Int8Array(R),
  pips: resourcePips,
};

/** From 0 to 1, how much of `cost` the hand covers, squared so that nearly there counts most. */
const readiness = (hand: ResourceCounts, cost: number[], rates: Int8Array): number => {
  let have = 0;
  let total = 0;
  let tradeable = 0;
  for (let i = 0; i < R; i++) {
    const held = hand[RESOURCES[i]!];
    const need = cost[i]!;
    total += need;
    if (held > need) {
      have += need;
      tradeable += Math.floor((held - need) / rates[i]!);
    } else have += held;
  }
  const share = (have + TRADEABLE * Math.min(tradeable, total - have)) / total;
  return share * share;
};

const handFeatures = (hand: ResourceCounts, plan: HandPlan, out: Float64Array): void => {
  const count = hand.wood + hand.brick + hand.sheep + hand.wheat + hand.rock;
  out[index.settlementReady] =
    plan.roadsToSpot < 0
      ? 0
      : readiness(hand, SETTLEMENT_WITH_ROADS[plan.roadsToSpot]!, plan.rates);
  out[index.cityReady] = plan.canUpgrade ? readiness(hand, COST.city, plan.rates) : 0;
  out[index.devCardReady] = plan.canBuyCard ? readiness(hand, COST.devCard, plan.rates) : 0;
  out[index.handCards] = count;
  out[index.overSeven] = Math.max(0, count - 7);
};

/** Measures everything about `player` in `state`, except the hand, and fills in the plan. */
const boardFeatures = (state: GameState, player: PlayerId, out: Float64Array): void => {
  const info = boardInfo(state.board);
  const { buildings, roads, robber } = state;
  const count = state.players.length;
  const me = state.players[player]!;
  const target = state.config.targetPoints;
  const plan = scratchPlan;

  resourcePips.fill(0);
  playerPips.fill(0);
  playerPoints.fill(0);
  plan.rates.fill(4);
  let blocked = 0;
  let numbers = 0;
  let harborPlain = false;
  let harborMask = 0;
  let ownSettlements = 0;

  for (let v = 0; v < buildings.length; v++) {
    const building = buildings[v];
    if (!building) continue;
    const size = building.kind === 'city' ? 2 : 1;
    const owner = building.player;
    playerPoints[owner]! += size;
    const robbed = VERTICES[v]!.hexes.includes(robber) ? info.hexPips[robber]! * size : 0;
    playerPips[owner]! += info.vertexPips[v]! * size - robbed;
    if (owner !== player) continue;

    if (size === 1) ownSettlements++;
    blocked += robbed;
    for (const hex of VERTICES[v]!.hexes) {
      const resource = info.hexResource[hex]!;
      if (resource < 0) continue;
      resourcePips[resource]! += info.hexPips[hex]! * size;
      numbers |= 1 << info.hexNumber[hex]!;
    }
    const harbor = info.vertexHarbor[v]!;
    if (harbor === ANY_HARBOR) harborPlain = true;
    else if (harbor >= 0) harborMask |= 1 << harbor;
  }

  let variety = 0;
  let scarce = 0;
  let harborUse = 0;
  for (let i = 0; i < R; i++) {
    const pips = resourcePips[i]!;
    out[FIRST_PIPS + i] = pips;
    variety += VARIETY[pips]!;
    scarce += pips * (info.scarcity[i]! - 1);
    if (harborMask & (1 << i)) {
      harborUse += pips;
      plan.rates[i] = 2;
    } else if (harborPlain) {
      harborUse += pips * 0.35;
      plan.rates[i] = 3;
    }
  }
  let numberCount = 0;
  for (let bits = numbers; bits; bits &= bits - 1) numberCount++;
  out[index.scarcity] = scarce;
  out[index.blockedPips] = blocked;
  out[index.resourceVariety] = variety;
  out[index.numberVariety] = numberCount;
  out[index.harbor] = harborUse;

  out[index.openSpots] = openSpots(buildings, roads, player, me.stock.roads, info.spotValue, plan);
  if (me.stock.settlements === 0) {
    plan.roadsToSpot = -1;
    out[index.openSpots]! *= 0.5;
  }
  plan.canUpgrade = ownSettlements > 0 && me.stock.cities > 0;
  plan.canBuyCard = state.deck.length > 0;

  let bestRoad = 0;
  let bestArmy = 0;
  for (let p = 0; p < count; p++) {
    if (state.longestRoad === p) playerPoints[p]! += 2;
    if (state.largestArmy === p) playerPoints[p]! += 2;
    if (p === player) continue;
    bestRoad = Math.max(bestRoad, state.players[p]!.roadLength);
    bestArmy = Math.max(bestArmy, state.players[p]!.playedDevCards.knight);
  }

  const held = me.devCards;
  const knights = me.playedDevCards.knight;
  out[index.points] = playerPoints[player]! + held.victoryPoint;
  out[index.knightsHeld] = held.knight;
  out[index.otherCardsHeld] = held.roadBuilder + held.harvest + held.monopoly;

  if (state.longestRoad === player) {
    out[index.roadProgress] = 1;
    out[index.roadLead] = Math.min(3, me.roadLength - bestRoad);
  } else {
    const share = Math.min(1, me.roadLength / Math.max(5, bestRoad + 1));
    out[index.roadProgress] = share * share;
    out[index.roadLead] = 0;
  }
  if (state.largestArmy === player) {
    out[index.armyProgress] = 1;
    out[index.armyLead] = Math.min(3, knights - bestArmy);
  } else {
    const share = Math.min(1, (knights + 0.4 * held.knight) / Math.max(3, bestArmy + 1));
    out[index.armyProgress] = share * share;
    out[index.armyLead] = 0;
  }

  let opponentPips = 0;
  let opponentPoints = 0;
  let leader = 0;
  for (let p = 0; p < count; p++) {
    if (p === player) continue;
    const { devCards } = state.players[p]!;
    // Only the number of cards is public; their kinds in a guessed state must not matter.
    const cards =
      devCards.knight +
      devCards.victoryPoint +
      devCards.roadBuilder +
      devCards.harvest +
      devCards.monopoly;
    const points = playerPoints[p]! + cards * HIDDEN_POINTS;
    const closeness = (points * points) / target;
    opponentPips += playerPips[p]! * (0.4 + (1.2 * points) / target);
    opponentPoints += 0.3 * closeness;
    leader = Math.max(leader, closeness);
  }
  out[index.opponentPips] = opponentPips;
  out[index.opponentPoints] = opponentPoints + 0.7 * leader;
};

/** Walks outward from the player's roads and values the free corners it can still reach. */
const openSpots = (
  buildings: GameState['buildings'],
  roads: GameState['roads'],
  player: PlayerId,
  roadsLeft: number,
  spotValue: Float64Array,
  plan: HandPlan,
): number => {
  distance.fill(-1);
  let tail = 0;
  for (let e = 0; e < roads.length; e++) {
    if (roads[e] !== player) continue;
    const [a, b] = EDGES[e]!.vertices;
    if (distance[a] === -1) {
      distance[a] = 0;
      queue[tail++] = a;
    }
    if (distance[b] === -1) {
      distance[b] = 0;
      queue[tail++] = b;
    }
  }
  plan.roadsToSpot = -1;
  const reach = Math.min(MAX_DISTANCE, roadsLeft);
  let first = 0;
  let second = 0;
  let third = 0;
  for (let head = 0; head < tail; head++) {
    const v = queue[head]!;
    const away = distance[v]!;
    const vertex = VERTICES[v]!;
    const building = buildings[v];
    // A road never continues through an opponent's building.
    if (building && building.player !== player) continue;
    if (!building && vertex.neighbors.every((n) => !buildings[n])) {
      // The queue is in order of distance, so the first spot found is the nearest.
      if (plan.roadsToSpot < 0) plan.roadsToSpot = away;
      const value = spotValue[v]! * DISTANCE_DISCOUNT[away]!;
      if (value > first) {
        third = second;
        second = first;
        first = value;
      } else if (value > second) {
        third = second;
        second = value;
      } else if (value > third) third = value;
    }
    if (away === reach) continue;
    for (const e of vertex.edges) {
      if (roads[e] !== null) continue;
      const [a, b] = EDGES[e]!.vertices;
      const next = a === v ? b : a;
      if (distance[next] !== -1) continue;
      distance[next] = away + 1;
      queue[tail++] = next;
    }
  }
  return first * SPOT_SHARES[0]! + second * SPOT_SHARES[1]! + third * SPOT_SHARES[2]!;
};

export const measure = (state: GameState, player: PlayerId): Float64Array => {
  boardFeatures(state, player, features);
  handFeatures(state.players[player]!.hand, scratchPlan, features);
  return features;
};

/** Winning outweighs everything else. */
const WIN = 10_000;

/** Scores `state` for `player`. `weights` comes from weightsFor. Higher is better. */
export const evaluate = (state: GameState, player: PlayerId, weights: Float64Array): number => {
  const f = measure(state, player);
  let score = f[index.points]! >= state.config.targetPoints ? WIN : 0;
  if (state.phase.kind === 'gameOver' && state.phase.winner !== player) score -= WIN;
  for (let i = 0; i < f.length; i++) score += f[i]! * weights[i]!;
  return score;
};

/** Every feature's contribution to the score, largest effect first. */
export const explain = (
  state: GameState,
  player: PlayerId,
  weights: Float64Array,
): { label: string; value: number }[] => {
  const f = measure(state, player);
  return FEATURES.map((name, i) => ({ label: FEATURE_LABELS[name], value: f[i]! * weights[i]! }))
    .filter(({ value }) => Math.abs(value) >= 0.05)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
};

/** Reads off what `player` could do with cards; pass the result to handValue. */
export const handPlan = (state: GameState, player: PlayerId): HandPlan => {
  boardFeatures(state, player, features);
  return { ...scratchPlan, rates: scratchPlan.rates.slice(), pips: resourcePips.slice() };
};

const handScratch = new Float64Array(FEATURES.length);

/** The part of the score that depends on the cards in hand, for comparing trades and discards. */
export const handValue = (hand: ResourceCounts, plan: HandPlan, weights: Float64Array): number => {
  handFeatures(hand, plan, handScratch);
  let value = 0;
  for (let i = index.settlementReady; i <= index.overSeven; i++) {
    value += handScratch[i]! * weights[i]!;
  }
  return value;
};

/** How far along the game is, from 0 at the start to 1 when someone is one point away. */
export const gameStage = (state: GameState): number => {
  let most = 0;
  const points = [0, 0, 0, 0];
  for (const building of state.buildings) {
    if (building) points[building.player]! += building.kind === 'city' ? 2 : 1;
  }
  state.players.forEach((_, p) => {
    const awards = Number(state.longestRoad === p) + Number(state.largestArmy === p);
    most = Math.max(most, points[p]! + 2 * awards);
  });
  return Math.min(1, Math.max(0, (most - 2) / (state.config.targetPoints - 3)));
};

/** Blend once per decision, so that candidate moves are all judged by the same weights. */
export const weightsFor = (state: GameState, weights: Weights): Float64Array =>
  blendWeights(weights, gameStage(state));
