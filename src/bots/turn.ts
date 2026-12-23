import {
  applyInPlace,
  cloneState,
  DEV_CARDS,
  getLegalActions,
  HEXES,
  RESOURCES,
  robberSpots,
} from '../engine/index.ts';
import type { Action, GameState } from '../engine/index.ts';
import { unseenDevCards } from './counting.ts';
import { evaluate } from './evaluate.ts';
import type { Position } from './position.ts';
import { scoreHexes } from './robber.ts';

/** Playing a card must beat holding it by this much, so cards are not spent on trifles. */
const CARD_THRESHOLD = 0.5;
/** Longest chain of builds and trades to follow after a card that brings in resources. */
const MAX_FOLLOW_UPS = 5;

export interface Scored {
  action: Action;
  value: number;
}

const after = (state: GameState, action: Action): GameState => {
  const next = cloneState(state);
  const error = applyInPlace(next, action);
  if (error) throw new Error(`${action.type}: ${error.message}`);
  return next;
};

/** Averages over the cards nobody has seen, since the top of the deck is unknown. */
const scoreBuyingCard = (position: Position, state: GameState): number => {
  const { me, weights, input } = position;
  const unseen = unseenDevCards(input.view);
  const total = DEV_CARDS.reduce((sum, card) => sum + unseen[card], 0);
  const next = cloneState(state);
  let value = 0;
  for (const card of DEV_CARDS) {
    if (unseen[card] === 0) continue;
    next.deck[next.deck.length - 1] = card;
    value +=
      (unseen[card] / total) *
      evaluate(after(next, { player: me, type: 'buyDevCard' }), me, weights);
  }
  return value;
};

const isBuild = ({ type }: Action): boolean =>
  type === 'buildRoad' || type === 'buildSettlement' || type === 'buildCity';

/** Follows the most promising builds and supply trades to see where a windfall could lead. */
const bestFollowUp = (position: Position, start: GameState): number => {
  const { me, weights } = position;
  let state = start;
  let value = evaluate(state, me, weights);
  for (let step = 0; step < MAX_FOLLOW_UPS; step++) {
    let next: GameState | null = null;
    for (const action of getLegalActions(state, me)) {
      if (!isBuild(action) && action.type !== 'supplyTrade') continue;
      const candidate = after(state, action);
      const score = evaluate(candidate, me, weights);
      if (score > value) {
        value = score;
        next = candidate;
      }
    }
    if (!next) break;
    state = next;
  }
  return value;
};

/** The position after a supply trade, or after the best build that the trade makes possible. */
const scoreSupplyTrade = (position: Position, state: GameState, action: Action): number => {
  const { me, weights } = position;
  const next = after(state, action);
  let value = evaluate(next, me, weights);
  for (const build of getLegalActions(next, me)) {
    if (isBuild(build)) value = Math.max(value, evaluate(after(next, build), me, weights));
  }
  return value;
};

const scoreKnight = (position: Position, state: GameState): number => {
  const next = after(state, { player: position.me, type: 'playKnight' });
  if (next.phase.kind === 'gameOver') return evaluate(next, position.me, position.weights);
  const hexes = scoreHexes(position, robberSpots(next, position.me), next);
  return Math.max(...hexes.map(({ value }) => value)) - CARD_THRESHOLD;
};

const scoreMonopoly = (position: Position, state: GameState, action: Action): number => {
  if (action.type !== 'playMonopoly') return -Infinity;
  // Use the average over what opponents may hold, not only the likeliest hands.
  const i = RESOURCES.indexOf(action.resource);
  const { me, count } = position;
  const expected = count.expected.reduce((sum, hand, p) => sum + (p === me ? 0 : hand[i]!), 0);
  const next = after(state, action);
  const held = state.players[me]!.hand[action.resource];
  next.players[me]!.hand[action.resource] = held + Math.floor(expected);
  return bestFollowUp(position, next) - CARD_THRESHOLD;
};

/** Scores one listed action by the position it leads to. */
const scoreAction = (position: Position, action: Action): number => {
  const { state, me, weights } = position;
  switch (action.type) {
    case 'endTurn':
    case 'roll':
      return evaluate(state, me, weights);
    case 'buyDevCard':
      return scoreBuyingCard(position, state);
    case 'supplyTrade':
      return scoreSupplyTrade(position, state, action);
    case 'playKnight':
      return scoreKnight(position, state);
    case 'playMonopoly':
      return scoreMonopoly(position, state, action);
    case 'playHarvest':
      return bestFollowUp(position, after(state, action)) - CARD_THRESHOLD;
    case 'playRoadBuilder':
      return scoreRoadBuilder(position, after(state, action)) - CARD_THRESHOLD;
    default:
      return evaluate(after(state, action), me, weights);
  }
};

const scoreRoadBuilder = (position: Position, start: GameState): number => {
  const { me, weights } = position;
  let state = start;
  let value = evaluate(state, me, weights);
  while (state.phase.kind === 'roadBuilding') {
    const options = getLegalActions(state, me).map((action) => after(state, action));
    if (options.length === 0) break;
    const scores = options.map((option) => evaluate(option, me, weights));
    value = Math.max(...scores);
    state = options[scores.indexOf(value)]!;
  }
  return value;
};

export const scoreActions = (position: Position): Scored[] =>
  position.input.legal.map((action) => ({ action, value: scoreAction(position, action) }));

/**
 * Before the roll the only question is whether to play a Knight now. It is worth it when the
 * robber sits on us, or when it wins Largest Army; otherwise the card can wait for the roll.
 */
export const knightBeforeRolling = (position: Position): Scored | null => {
  const { state, me, weights, input } = position;
  const action = input.legal.find((a) => a.type === 'playKnight');
  if (!action) return null;
  const winsArmy = state.largestArmy !== me && after(state, action).largestArmy === me;
  const blocked = HEXES[state.robber]!.vertices.some((v) => state.buildings[v]?.player === me);
  if (!winsArmy && !blocked) return null;
  const value = scoreKnight(position, state);
  return value > evaluate(state, me, weights) ? { action, value } : null;
};
