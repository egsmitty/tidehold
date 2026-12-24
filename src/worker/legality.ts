import {
  checkAction,
  countCards,
  DEV_CARDS,
  DEV_DECK,
  emptyCounts,
  emptyDevCounts,
  RESOURCES,
  stateFromView,
  SUPPLY_PER_RESOURCE,
} from '../engine/index.ts';
import type { Action, DevCard, PlayerView, Resource, ResourceCounts } from '../engine/index.ts';
import type { DecideInput } from './protocol.ts';

/** Compares plain data without caring about the order of keys. */
const sameData = (a: unknown, b: unknown): boolean => {
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => sameData(a[key as keyof typeof a], b[key as keyof typeof b]))
  );
};

/**
 * Any full state that fits the view, so that the engine can judge the actions it does not list.
 * Their legality depends only on what the viewer can see, so it does not matter which one.
 */
export const someStateFor = (view: PlayerView) => {
  const cards: Resource[] = RESOURCES.flatMap((resource) =>
    Array<Resource>(SUPPLY_PER_RESOURCE - view.supply[resource] - view.own.hand[resource]).fill(
      resource,
    ),
  );
  const devCards: DevCard[] = DEV_CARDS.flatMap((card) => {
    const played = view.players.reduce((sum, player) => sum + player.playedDevCards[card], 0);
    return Array<DevCard>(DEV_DECK[card] - played - view.own.devCards[card]).fill(card);
  });
  const hands = view.players.map((player, id) => {
    if (id === view.viewer) return { ...view.own.hand };
    const hand = emptyCounts();
    for (const card of cards.splice(0, player.handCount)) hand[card]++;
    return hand;
  });
  const devHands = view.players.map((player, id) => {
    if (id === view.viewer) return { ...view.own.devCards };
    const hand = emptyDevCounts();
    for (const card of devCards.splice(0, player.devCount)) hand[card]++;
    return hand;
  });
  const eventDeck = Array.from({ length: view.eventDeckSize }, (_, i) => i);
  return stateFromView(view, { hands, devCards: devHands, deck: devCards, rng: 0, eventDeck });
};

/** Why the engine would refuse this action, or null when it is legal. */
export const findProblem = ({ view, legal }: DecideInput, action: Action): string | null => {
  if (legal.some((option) => sameData(option, action))) return null;
  const unlisted =
    action.type === 'offerTrade' ||
    action.type === 'discard' ||
    (action.type === 'respondTrade' && action.response.kind === 'counter');
  if (!unlisted) return `${action.type} is not on the list of legal actions`;
  if (action.player !== view.viewer) return 'The action belongs to another player';
  return checkAction(someStateFor(view), action)?.message ?? null;
};

/** Gives up cards from the largest pile each time, which keeps the hand varied. */
const evenDiscard = (hand: ResourceCounts, count: number): ResourceCounts => {
  const left = { ...hand };
  const cards = emptyCounts();
  for (let i = 0; i < count; i++) {
    const largest = RESOURCES.reduce((best, r) => (left[r] > left[best] ? r : best));
    left[largest]--;
    cards[largest]++;
  }
  return cards;
};

/** Quiet moves first: a stand-in should not spend the bot's cards for it. */
const QUIET: Action['type'][] = ['endTurn', 'cancelTrade', 'passMarket', 'roll'];

/** A safe legal move for when the bot has none to give. */
export const fallbackAction = ({ view, legal }: DecideInput): Action | null => {
  const { phase, viewer, own } = view;
  const owed = phase.kind === 'discarding' ? (phase.owed[viewer] ?? 0) : 0;
  if (owed > 0 && countCards(own.hand) >= owed) {
    return { player: viewer, type: 'discard', cards: evenDiscard(own.hand, owed) };
  }
  return (
    legal.find((action) => QUIET.includes(action.type)) ??
    legal.find((action) => action.type === 'respondTrade' && action.response.kind === 'decline') ??
    legal[0] ??
    null
  );
};
