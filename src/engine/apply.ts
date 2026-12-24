/** Carries out actions. `applyInPlace` holds the rules; `applyAction` is its pure wrapper. */
import { checkAction } from './check.ts';
import {
  COSTS,
  EVENT_DECK_RESHUFFLE_AT,
  HAND_LIMIT,
  LARGEST_ARMY_MINIMUM,
  LONGEST_ROAD_MINIMUM,
  TERRAIN_RESOURCE,
  countCards,
  emptyCounts,
  emptyDevCounts,
} from './constants.ts';
import { HEXES, VERTICES } from './geometry.ts';
import { pointsOf, roadSpots, robberVictims, supplyRates, visiblePointsOf } from './queries.ts';
import { longestTrail } from './roads.ts';
import { type Rng, nextInt } from './rng.ts';
import { cloneState, newEventDeck } from './state.ts';
import {
  type Action,
  type ApplyResult,
  type DevCard,
  type GameEvent,
  type GameState,
  type HexId,
  type PlayerId,
  RESOURCES,
  type Resource,
  type ResourceCounts,
  type Resume,
  type RuleError,
  type TradeTerms,
  type VertexId,
} from './types.ts';

type Log = GameEvent[] | undefined;

/** Runs `use` with the state's own generator and stores how far it advanced. */
const withRng = <T>(state: GameState, use: (rng: Rng) => T): T => {
  const rng = { state: state.rng };
  const result = use(rng);
  state.rng = rng.state;
  return result;
};

const move = (from: ResourceCounts, to: ResourceCounts, cards: ResourceCounts) => {
  for (const r of RESOURCES) {
    from[r] -= cards[r];
    to[r] += cards[r];
  }
};

const pay = (state: GameState, player: PlayerId, cost: ResourceCounts) =>
  move(state.players[player]!.hand, state.supply, cost);

// --- Production and the robber ---

const produce = (state: GameState, number: number, log: Log) => {
  const gains = state.players.map(emptyCounts);
  state.board.hexes.forEach((hex, id) => {
    const resource = TERRAIN_RESOURCE[hex.terrain];
    if (hex.number !== number || id === state.robber || !resource) return;
    for (const vertex of HEXES[id]!.vertices) {
      const building = state.buildings[vertex];
      if (building) gains[building.player]![resource] += building.kind === 'city' ? 2 : 1;
    }
  });

  const short: Resource[] = [];
  for (const r of RESOURCES) {
    const owed = gains.filter((gain) => gain[r] > 0);
    const total = owed.reduce((sum, gain) => sum + gain[r], 0);
    if (total <= state.supply[r]) continue;
    short.push(r);
    // Only a player who is owed alone takes what is left; otherwise nobody gets any.
    const remainder = owed.length === 1 ? state.supply[r] : 0;
    for (const gain of owed) gain[r] = remainder;
  }

  gains.forEach((gain, player) => move(state.supply, state.players[player]!.hand, gain));
  log?.push({ type: 'produced', gains, short });
};

const rollDice = (state: GameState): { dice: [number, number]; reshuffled: boolean } => {
  if (!state.config.houseRules.eventDeck)
    return {
      dice: withRng(state, (rng) => [nextInt(rng, 6) + 1, nextInt(rng, 6) + 1]),
      reshuffled: false,
    };

  const card = state.eventDeck.pop()!;
  const reshuffled = state.eventDeck.length <= EVENT_DECK_RESHUFFLE_AT;
  if (reshuffled) state.eventDeck = withRng(state, newEventDeck);
  return { dice: [Math.floor(card / 6) + 1, (card % 6) + 1], reshuffled };
};

const roll = (state: GameState, player: PlayerId, log: Log) => {
  const { dice, reshuffled } = rollDice(state);
  const total = dice[0] + dice[1];
  state.dice = dice;
  log?.push({ type: 'rolled', player, dice });
  if (reshuffled) log?.push({ type: 'eventDeckShuffled' });

  if (total === 7) {
    const owed = state.players.map(({ hand }) => {
      const cards = countCards(hand);
      return cards > HAND_LIMIT ? Math.floor(cards / 2) : 0;
    });
    state.phase = owed.some((n) => n > 0)
      ? { kind: 'discarding', owed }
      : { kind: 'movingRobber', resume: 'actions' };
    return;
  }

  produce(state, total, log);
  state.phase = { kind: 'actions' };
  if (total === 12 && state.config.houseRules.marketDay) {
    const count = state.players.length;
    state.phase = {
      kind: 'marketDay',
      queue: Array.from({ length: count }, (_, i) => (player + i) % count),
    };
    log?.push({ type: 'marketOpened' });
  }
};

const steal = (state: GameState, player: PlayerId, victim: PlayerId, log: Log) => {
  const from = state.players[victim]!.hand;
  let pick = withRng(state, (rng) => nextInt(rng, countCards(from)));
  const resource = RESOURCES.find((r) => (pick -= from[r]) < 0)!;
  from[resource] -= 1;
  state.players[player]!.hand[resource] += 1;
  log?.push({ type: 'stole', player, victim, resource });
};

const moveRobber = (state: GameState, player: PlayerId, hex: HexId, resume: Resume, log: Log) => {
  state.robber = hex;
  log?.push({ type: 'robberMoved', player, hex });
  const victims = robberVictims(state, player, hex);
  if (victims.length > 1) {
    state.phase = { kind: 'stealing', victims, resume };
    return;
  }
  if (victims.length === 1) steal(state, player, victims[0]!, log);
  state.phase = { kind: resume };
};

// --- Awards ---

const updateLongestRoad = (state: GameState, log: Log) => {
  const lengths = state.players.map((p) => p.roadLength);
  const longest = Math.max(...lengths);
  const holder = state.longestRoad;
  let next: PlayerId | null = null;
  if (longest >= LONGEST_ROAD_MINIMUM) {
    if (holder !== null && lengths[holder] === longest) next = holder;
    else if (lengths.filter((length) => length === longest).length === 1)
      next = lengths.indexOf(longest);
  }
  if (next === holder) return;
  state.longestRoad = next;
  log?.push({ type: 'longestRoadChanged', holder: next });
};

const measureRoad = (state: GameState, player: PlayerId) => {
  state.players[player]!.roadLength = longestTrail(state.roads, state.buildings, player);
};

const updateLargestArmy = (state: GameState, player: PlayerId, log: Log) => {
  const knights = (id: PlayerId) => state.players[id]!.playedDevCards.knight;
  const holder = state.largestArmy;
  if (holder === player || knights(player) < LARGEST_ARMY_MINIMUM) return;
  if (holder !== null && knights(player) <= knights(holder)) return;
  state.largestArmy = player;
  log?.push({ type: 'largestArmyChanged', holder: player });
};

// --- Building ---

const buildRoad = (state: GameState, player: PlayerId, edge: number, log: Log) => {
  const { phase } = state;
  const free = phase.kind !== 'actions';
  if (!free) pay(state, player, COSTS.road);
  state.roads[edge] = player;
  state.players[player]!.stock.roads -= 1;
  log?.push({ type: 'builtRoad', player, edge, free });
  measureRoad(state, player);
  updateLongestRoad(state, log);

  if (phase.kind === 'setupRoad') {
    advanceSetup(state, log);
  } else if (phase.kind === 'roadBuilding') {
    const remaining = phase.remaining - 1;
    const canGoOn =
      remaining > 0 &&
      state.players[player]!.stock.roads > 0 &&
      roadSpots(state, player).length > 0;
    state.phase = canGoOn ? { ...phase, remaining } : { kind: phase.resume };
  }
};

const buildSettlement = (state: GameState, player: PlayerId, vertex: VertexId, log: Log) => {
  const setup = state.phase.kind === 'setupSettlement';
  if (!setup) pay(state, player, COSTS.settlement);
  state.buildings[vertex] = { player, kind: 'settlement' };
  state.players[player]!.stock.settlements -= 1;
  log?.push({ type: 'builtSettlement', player, vertex, free: setup });

  if (setup) {
    state.setupPlaced += 1;
    if (state.setupPlaced > state.players.length) giveStartingCards(state, player, vertex, log);
    state.phase = { kind: 'setupRoad', settlement: vertex };
    return;
  }
  // The new building may cut an opponent's road.
  const cut = new Set(VERTICES[vertex]!.edges.map((edge) => state.roads[edge]!));
  for (const owner of cut) if (owner !== null && owner !== player) measureRoad(state, owner);
  updateLongestRoad(state, log);
};

const giveStartingCards = (state: GameState, player: PlayerId, vertex: VertexId, log: Log) => {
  const cards = emptyCounts();
  for (const hex of VERTICES[vertex]!.hexes) {
    const resource = TERRAIN_RESOURCE[state.board.hexes[hex]!.terrain];
    if (resource) cards[resource] += 1;
  }
  move(state.supply, state.players[player]!.hand, cards);
  log?.push({ type: 'startingCards', player, cards });
};

// --- Turn order ---

/** Snake order: once round from the starting player, then once back. */
const advanceSetup = (state: GameState, log: Log) => {
  const count = state.players.length;
  const placed = state.setupPlaced;
  if (placed === 2 * count) {
    startTurn(state, state.startingPlayer, log);
    return;
  }
  const step = placed < count ? placed : 2 * count - 1 - placed;
  state.activePlayer = (state.startingPlayer + step) % count;
  state.phase = { kind: 'setupSettlement' };
};

const startTurn = (state: GameState, player: PlayerId, log: Log) => {
  state.activePlayer = player;
  state.turn += 1;
  state.dice = null;
  state.devPlayedThisTurn = false;
  state.builtThisTurn = false;
  state.phase = { kind: 'beforeRoll' };
  log?.push({ type: 'turnStarted', player, turn: state.turn });
};

/** You can only win on your own turn, so only the active player is checked. */
const checkForWinner = (state: GameState, log: Log) => {
  if (state.turn === 0) return;
  const winner = state.activePlayer;
  const points = visiblePointsOf(state, winner) + state.players[winner]!.devCards.victoryPoint;
  if (points < state.config.targetPoints) return;
  state.phase = { kind: 'gameOver', winner };
  log?.push({ type: 'gameWon', winner, points: state.players.map((_, id) => pointsOf(state, id)) });
};

// --- Development cards and trades ---

const playCard = (state: GameState, player: PlayerId, card: DevCard, log: Log) => {
  state.players[player]!.devCards[card] -= 1;
  state.players[player]!.playedDevCards[card] += 1;
  state.devPlayedThisTurn = true;
  log?.push({ type: 'playedDevCard', player, card });
};

const swap = (
  state: GameState,
  player: PlayerId,
  partner: PlayerId,
  terms: TradeTerms,
  log: Log,
) => {
  const mine = state.players[player]!.hand;
  const theirs = state.players[partner]!.hand;
  move(mine, theirs, terms.give);
  move(theirs, mine, terms.want);
  log?.push({ type: 'traded', player, partner, terms });
};

/** Back to the actions phase, or on to the next player in a market round. */
const afterTrade = (state: GameState, marketQueue: PlayerId[] | null, log: Log) => {
  if (marketQueue && marketQueue.length > 0) {
    state.phase = { kind: 'marketDay', queue: marketQueue };
    return;
  }
  if (marketQueue) log?.push({ type: 'marketClosed' });
  state.phase = { kind: 'actions' };
};

/** What a player pays for on their turn. */
const BUILDING: Action['type'][] = ['buildRoad', 'buildSettlement', 'buildCity', 'buyDevCard'];

/** Assumes the action has passed `checkAction`. */
const perform = (state: GameState, action: Action, log: Log): void => {
  const { player } = action;
  const { phase } = state;
  const own = state.players[player]!;
  // Setup and the free roads of a card are not building in this sense.
  if (phase.kind === 'actions' && BUILDING.includes(action.type)) state.builtThisTurn = true;

  switch (action.type) {
    case 'roll':
      if (action.entropy !== undefined) state.rng = action.entropy;
      return roll(state, player, log);

    case 'endTurn':
      own.boughtThisTurn = emptyDevCounts();
      return startTurn(state, (player + 1) % state.players.length, log);

    case 'buildRoad':
      return buildRoad(state, player, action.edge, log);

    case 'buildSettlement':
      return buildSettlement(state, player, action.vertex, log);

    case 'buildCity':
      pay(state, player, COSTS.city);
      state.buildings[action.vertex] = { player, kind: 'city' };
      own.stock.cities -= 1;
      own.stock.settlements += 1;
      log?.push({ type: 'builtCity', player, vertex: action.vertex });
      return;

    case 'buyDevCard': {
      pay(state, player, COSTS.devCard);
      const card = state.deck.pop()!;
      own.devCards[card] += 1;
      own.boughtThisTurn[card] += 1;
      log?.push({ type: 'boughtDevCard', player, card });
      return;
    }

    case 'playKnight':
      playCard(state, player, 'knight', log);
      updateLargestArmy(state, player, log);
      state.phase = { kind: 'movingRobber', resume: phase.kind as Resume };
      return;

    case 'playRoadBuilder':
      playCard(state, player, 'roadBuilder', log);
      state.phase = { kind: 'roadBuilding', remaining: 2, resume: phase.kind as Resume };
      return;

    case 'playHarvest': {
      playCard(state, player, 'harvest', log);
      const cards = emptyCounts();
      for (const r of action.resources) cards[r] += 1;
      move(state.supply, own.hand, cards);
      log?.push({ type: 'harvested', player, cards });
      return;
    }

    case 'playMonopoly': {
      playCard(state, player, 'monopoly', log);
      const { resource } = action;
      const taken = state.players.map((other) => (other === own ? 0 : other.hand[resource]));
      state.players.forEach((other, id) => (other.hand[resource] -= taken[id]!));
      own.hand[resource] += taken.reduce((a, b) => a + b, 0);
      log?.push({ type: 'monopolized', player, resource, taken });
      return;
    }

    case 'moveRobber':
      if (phase.kind === 'movingRobber') moveRobber(state, player, action.hex, phase.resume, log);
      return;

    case 'steal':
      if (phase.kind !== 'stealing') return;
      steal(state, player, action.victim, log);
      state.phase = { kind: phase.resume };
      return;

    case 'discard': {
      if (phase.kind !== 'discarding') return;
      pay(state, player, action.cards);
      log?.push({ type: 'discarded', player, cards: action.cards });
      const owed = phase.owed.map((n, id) => (id === player ? 0 : n));
      state.phase = owed.some((n) => n > 0)
        ? { kind: 'discarding', owed }
        : { kind: 'movingRobber', resume: 'actions' };
      return;
    }

    case 'supplyTrade': {
      const { give, want } = action;
      const giveCount = supplyRates(state, player)[give];
      own.hand[give] -= giveCount;
      state.supply[give] += giveCount;
      own.hand[want] += 1;
      state.supply[want] -= 1;
      log?.push({ type: 'supplyTraded', player, give, giveCount, want });
      return;
    }

    case 'offerTrade':
      state.phase = {
        kind: 'tradePending',
        offerer: player,
        terms: action.terms,
        responses: state.players.map(() => null),
        marketQueue: phase.kind === 'marketDay' ? phase.queue.slice(1) : null,
      };
      log?.push({ type: 'tradeOffered', player, terms: action.terms });
      return;

    case 'respondTrade':
      if (phase.kind !== 'tradePending') return;
      state.phase = {
        ...phase,
        responses: phase.responses.map((r, id) => (id === player ? action.response : r)),
      };
      log?.push({ type: 'tradeResponded', player, response: action.response });
      return;

    case 'completeTrade': {
      if (phase.kind !== 'tradePending') return;
      const response = phase.responses[action.partner]!;
      const terms = response.kind === 'counter' ? response.terms : phase.terms;
      swap(state, player, action.partner, terms, log);
      return afterTrade(state, phase.marketQueue, log);
    }

    case 'cancelTrade':
      if (phase.kind !== 'tradePending') return;
      log?.push({ type: 'tradeCancelled', player });
      return afterTrade(state, phase.marketQueue, log);

    case 'passMarket':
      if (phase.kind !== 'marketDay') return;
      log?.push({ type: 'marketPassed', player });
      return afterTrade(state, phase.queue.slice(1), log);
  }
};

/**
 * Changes `state` directly, for bot search. Returns an error, leaving `state` untouched, when the
 * action is illegal. Pass `events` to collect what happened.
 */
export const applyInPlace = (
  state: GameState,
  action: Action,
  events?: GameEvent[],
): RuleError | null => {
  const error = checkAction(state, action);
  if (error) return error;
  perform(state, action, events);
  checkForWinner(state, events);
  return null;
};

export const applyAction = (state: GameState, action: Action): ApplyResult => {
  const next = cloneState(state);
  const events: GameEvent[] = [];
  const error = applyInPlace(next, action, events);
  return error ? { ok: false, error } : { ok: true, state: next, events };
};
