/** Decides whether an action is legal and, if not, says why in words a player can read. */
import { COSTS, canAfford, countCards } from './constants.ts';
import { EDGES, HEXES, VERTICES } from './geometry.ts';
import {
  canPlaceRoad,
  cornerIsOpen,
  playersToAct,
  roadSpots,
  robberSpots,
  supplyRates,
  tradingOver,
  touchesOwnRoad,
} from './queries.ts';
import { isEntropy } from './rng.ts';
import {
  type Action,
  type DevCard,
  type GameState,
  type PlayerId,
  RESOURCES,
  type Resource,
  type ResourceCounts,
  type RuleError,
  type TradeTerms,
} from './types.ts';

const isId = (value: unknown, limit: number): boolean =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < limit;

const isResource = (value: unknown): value is Resource => RESOURCES.includes(value as Resource);

const areCounts = (value: ResourceCounts | null | undefined): value is ResourceCounts =>
  typeof value === 'object' &&
  value !== null &&
  RESOURCES.every((r) => Number.isInteger(value[r]) && value[r] >= 0);

/** Cards wanted with nothing offered in return: "What would you take for a rock?" */
export const isOpenRequest = (terms: TradeTerms): boolean => countCards(terms.give) === 0;

const termsProblem = (terms: TradeTerms | undefined, mayBeOpen = false): string | null => {
  if (!terms || !areCounts(terms.give) || !areCounts(terms.want))
    return 'That is not a valid offer.';
  if (countCards(terms.want) === 0 || (isOpenRequest(terms) && !mayBeOpen))
    return 'Both sides of a trade must give at least one card.';
  if (RESOURCES.some((r) => terms.give[r] > 0 && terms.want[r] > 0))
    return 'The same resource cannot be on both sides of a trade.';
  return null;
};

const devCardProblem = (state: GameState, player: PlayerId, card: DevCard): string | null => {
  const { kind } = state.phase;
  if (kind !== 'beforeRoll' && kind !== 'actions') return 'You cannot play a card right now.';
  const own = state.players[player]!;
  if (own.devCards[card] === 0) return 'You do not have that card.';
  if (state.devPlayedThisTurn) return 'You have already played a development card this turn.';
  if (own.devCards[card] <= own.boughtThisTurn[card])
    return 'A card cannot be played on the turn you bought it.';
  return null;
};

const inActions = (state: GameState): string | null => {
  if (state.phase.kind === 'actions') return null;
  return state.phase.kind === 'beforeRoll'
    ? 'Roll the dice first.'
    : 'Finish the current step first.';
};

const roadProblem = (state: GameState, player: PlayerId, edge: number): string | null => {
  if (!isId(edge, EDGES.length)) return 'There is no such edge.';
  const { phase } = state;
  const own = state.players[player]!;
  if (phase.kind === 'setupRoad') {
    if (state.roads[edge] !== null) return 'There is already a road there.';
    return EDGES[edge]!.vertices.includes(phase.settlement)
      ? null
      : 'This road must touch the settlement you just placed.';
  }
  if (phase.kind !== 'roadBuilding') {
    const wrongTime = inActions(state);
    if (wrongTime) return wrongTime;
    if (own.stock.roads === 0) return 'You have no roads left.';
    if (!canAfford(own.hand, COSTS.road)) return 'A road costs 1 wood and 1 brick.';
  }
  if (own.stock.roads === 0) return 'You have no roads left.';
  if (state.roads[edge] !== null) return 'There is already a road there.';
  return canPlaceRoad(state, player, edge) ? null : 'A road must connect to your own network.';
};

const settlementProblem = (state: GameState, player: PlayerId, vertex: number): string | null => {
  if (!isId(vertex, VERTICES.length)) return 'There is no such corner.';
  const setup = state.phase.kind === 'setupSettlement';
  const own = state.players[player]!;
  if (!setup) {
    const wrongTime = inActions(state);
    if (wrongTime) return wrongTime;
    if (own.stock.settlements === 0)
      return 'You have no settlements left. Upgrade one to a city first.';
    if (!canAfford(own.hand, COSTS.settlement))
      return 'A settlement costs 1 wood, 1 brick, 1 sheep and 1 wheat.';
  }
  if (state.buildings[vertex] !== null) return 'There is already a building there.';
  if (!cornerIsOpen(state, vertex)) return 'That is too close to another building.';
  if (!setup && !touchesOwnRoad(state, player, vertex))
    return 'A settlement must touch one of your roads.';
  return null;
};

const problem = (state: GameState, action: Action): string | null => {
  const { phase } = state;
  const { player } = action;
  if (phase.kind === 'gameOver') return 'The game is over.';
  if (!isId(player, state.players.length)) return 'There is no such player.';
  // The offerer may close a trade early, without waiting for every answer.
  const closingTrade = phase.kind === 'tradePending' && phase.offerer === player;
  if (!closingTrade && !playersToAct(phase, state.activePlayer).includes(player))
    return 'It is not your turn.';
  const own = state.players[player]!;

  switch (action.type) {
    case 'roll':
      if (action.entropy !== undefined && !isEntropy(action.entropy))
        return 'Invalid dice entropy.';
      if (phase.kind === 'beforeRoll') return null;
      return state.dice ? 'You have already rolled.' : 'You cannot roll right now.';

    case 'endTurn':
      return inActions(state);

    case 'buildRoad':
      return roadProblem(state, player, action.edge);

    case 'buildSettlement':
      return settlementProblem(state, player, action.vertex);

    case 'buildCity': {
      const wrongTime = inActions(state);
      if (wrongTime) return wrongTime;
      if (own.stock.cities === 0) return 'You have no cities left.';
      if (!canAfford(own.hand, COSTS.city)) return 'A city costs 2 wheat and 3 rock.';
      const building = isId(action.vertex, VERTICES.length) ? state.buildings[action.vertex] : null;
      return building?.player === player && building.kind === 'settlement'
        ? null
        : 'A city must replace one of your settlements.';
    }

    case 'buyDevCard':
      return (
        inActions(state) ??
        (state.deck.length === 0
          ? 'The development deck is empty.'
          : canAfford(own.hand, COSTS.devCard)
            ? null
            : 'A development card costs 1 sheep, 1 wheat and 1 rock.')
      );

    case 'playKnight':
      return devCardProblem(state, player, 'knight');

    case 'playRoadBuilder':
      return (
        devCardProblem(state, player, 'roadBuilder') ??
        (own.stock.roads === 0
          ? 'You have no roads left.'
          : roadSpots(state, player).length === 0
            ? 'You have nowhere to build a road.'
            : null)
      );

    case 'playHarvest': {
      const notNow = devCardProblem(state, player, 'harvest');
      if (notNow) return notNow;
      const { resources } = action;
      if (!Array.isArray(resources) || !resources.every(isResource))
        return 'Choose which resources to take.';
      const available = countCards(state.supply);
      if (available === 0) return 'The supply is empty.';
      if (resources.length !== Math.min(2, available)) return 'Choose two cards from the supply.';
      return resources.every((r) => resources.filter((x) => x === r).length <= state.supply[r])
        ? null
        : 'The supply does not have those cards.';
    }

    case 'playMonopoly':
      return (
        devCardProblem(state, player, 'monopoly') ??
        (isResource(action.resource) ? null : 'Name a resource.')
      );

    case 'moveRobber':
      if (phase.kind !== 'movingRobber') return 'You cannot move the robber right now.';
      if (!isId(action.hex, HEXES.length)) return 'There is no such hex.';
      if (action.hex === state.robber) return 'The robber must move to a different hex.';
      return robberSpots(state, player).includes(action.hex)
        ? null
        : 'The friendly robber leaves players with 2 or fewer points alone.';

    case 'steal':
      if (phase.kind !== 'stealing') return 'There is nothing to steal right now.';
      return phase.victims.includes(action.victim) ? null : 'You cannot steal from that player.';

    case 'discard': {
      if (phase.kind !== 'discarding') return 'There is nothing to discard right now.';
      if (!areCounts(action.cards)) return 'Choose which cards to discard.';
      const owed = phase.owed[player]!;
      if (countCards(action.cards) !== owed) return `You must discard exactly ${owed} cards.`;
      return canAfford(own.hand, action.cards) ? null : 'You do not have those cards.';
    }

    case 'supplyTrade': {
      const wrongTime = inActions(state) ?? tradingOver(state);
      if (wrongTime) return wrongTime;
      const { give, want } = action;
      if (!isResource(give) || !isResource(want)) return 'Choose what to trade.';
      if (give === want) return 'Choose a different resource to receive.';
      const rate = supplyRates(state, player)[give];
      if (own.hand[give] < rate) return `You need ${rate} ${give} to trade with the supply.`;
      return state.supply[want] > 0 ? null : `The supply has no ${want} left.`;
    }

    case 'offerTrade': {
      if (phase.kind !== 'marketDay') {
        const wrongTime = inActions(state) ?? tradingOver(state);
        if (wrongTime) return wrongTime;
      }
      return (
        // An open request can only be answered with a price, so it never becomes a gift.
        termsProblem(action.terms, true) ??
        (canAfford(own.hand, action.terms.give) ? null : 'You do not have the cards you offer.')
      );
    }

    case 'respondTrade': {
      if (phase.kind !== 'tradePending') return 'There is no offer to answer.';
      if (player === phase.offerer) return 'You cannot answer your own offer.';
      const { response } = action;
      if (response?.kind === 'decline') return null;
      if (response?.kind === 'accept') {
        if (isOpenRequest(phase.terms)) return 'Say what you want in return.';
        return canAfford(own.hand, phase.terms.want) ? null : 'You do not have those cards.';
      }
      if (response?.kind !== 'counter') return 'Accept, decline or counter.';
      return (
        termsProblem(response.terms) ??
        (canAfford(own.hand, response.terms.want) ? null : 'You do not have the cards you offer.')
      );
    }

    case 'completeTrade': {
      if (phase.kind !== 'tradePending' || !closingTrade) return 'There is no offer to complete.';
      const response = isId(action.partner, state.players.length)
        ? phase.responses[action.partner]
        : null;
      if (!response || response.kind === 'decline') return 'That player has not agreed to a trade.';
      const terms = response.kind === 'counter' ? response.terms : phase.terms;
      // The partner's side was checked when they answered, and hands can't change in between.
      return canAfford(own.hand, terms.give) ? null : 'You do not have the cards for that trade.';
    }

    case 'cancelTrade':
      return closingTrade ? null : 'There is no offer to cancel.';

    case 'passMarket':
      return phase.kind === 'marketDay' ? null : 'There is no market right now.';

    default:
      return 'Unknown action.';
  }
};

export const checkAction = (state: GameState, action: Action): RuleError | null => {
  const message = problem(state, action);
  return message === null ? null : { message };
};
