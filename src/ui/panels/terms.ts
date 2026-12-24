import {
  COSTS,
  SUPPLY_PER_RESOURCE,
  canAfford,
  countCards,
  emptyCounts,
  isOpenRequest,
  type TradeResponse,
  type TradeTerms,
} from '../../engine/index.ts';
import { RESOURCES, type Action, type PlayerId, type ResourceCounts } from '../../engine/types.ts';
import type { Personality } from '../../bots/index.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import type { Buildable } from '../game/availability.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { joinWords } from '../text/describe.ts';

/** A trade as the person at the screen sees it. The engine's terms are the offerer's view. */
export interface MyTerms {
  iGive: ResourceCounts;
  iGet: ResourceCounts;
}

/**
 * The most of one resource that can be asked for: all there are in the box. It is deliberately
 * the same for every resource and position. A limit that followed the cards in play would tell the
 * player what the others hold.
 */
export const MOST_TO_ASK = SUPPLY_PER_RESOURCE;

export const myView = (terms: TradeTerms, iAmOfferer: boolean): MyTerms =>
  iAmOfferer ? { iGive: terms.give, iGet: terms.want } : { iGive: terms.want, iGet: terms.give };

/** What a trade would let you build, and what you could then no longer pay for. */
export const outcomeOf = (hand: ResourceCounts, { iGive, iGet }: MyTerms) => {
  const after = emptyCounts();
  for (const r of RESOURCES) after[r] = hand[r] - iGive[r] + iGet[r];
  const kinds = Object.keys(COSTS) as Buildable[];
  return {
    gained: kinds.filter((k) => canAfford(after, COSTS[k]) && !canAfford(hand, COSTS[k])),
    lost: kinds.filter((k) => !canAfford(after, COSTS[k]) && canAfford(hand, COSTS[k])),
  };
};

export const respond = (response: TradeResponse): Action => ({
  player: HUMAN,
  type: 'respondTrade',
  response,
});

/** How a counter differs from the original: "Give 1 more wheat. Get 1 less rock." */
export const changesText = (original: MyTerms, counter: MyTerms): string => {
  const changes = (side: keyof MyTerms) =>
    joinWords(
      RESOURCES.flatMap((r) => {
        const change = counter[side][r] - original[side][r];
        const amount = `${Math.abs(change)} ${change > 0 ? 'more' : 'less'} ${RESOURCE_NAMES[r]}`;
        return change === 0 ? [] : [amount];
      }),
    );
  const give = changes('iGive');
  const get = changes('iGet');
  return [give && `Give ${give}.`, get && `Get ${get}.`].filter(Boolean).join(' ');
};

const PASSING: Record<Personality, string> = {
  balanced: 'That does not add up for me.',
  expander: 'Not this one. I have roads to think about.',
  cityBuilder: 'I will pass. My cities come first.',
  army: 'No. I have other plans for my cards.',
};
const AGREEING: Record<Personality, string> = {
  balanced: 'Fair enough. Deal.',
  expander: 'Deal. Onward!',
  cityBuilder: 'Good. We both gain by it.',
  army: 'Agreed. Hand them over.',
};
const COUNTERING: Record<Personality, string> = {
  balanced: 'Close. Try this instead.',
  expander: 'I would go this far.',
  cityBuilder: 'I need a better price than that.',
  army: 'These are my terms.',
};
/** For an open request, where naming a price is not haggling. */
const PRICING: Record<Personality, string> = {
  balanced: 'This seems fair.',
  expander: 'For this, yes.',
  cityBuilder: 'That is my price.',
  army: 'Pay up and it is yours.',
};

const PEOPLE: Record<TradeResponse['kind'], string> = {
  accept: 'Accepts.',
  decline: 'Declines.',
  counter: 'Makes a counteroffer.',
};

/**
 * What a computer player says with its answer. Every remark follows from things everyone can see,
 * never from the cards behind the answer: a bot that lacks the cards and one that only wants to
 * keep them sound the same.
 */
export const remarkFor = (
  response: TradeResponse,
  player: PlayerId,
  { view, opponents, tradeReasons }: GameSnapshot,
  terms: TradeTerms,
): string => {
  // People speak for themselves; only what they answered is shown.
  if (!opponents[player]) return PEOPLE[response.kind];
  const { personality } = opponents[player];
  if (response.kind === 'accept') return AGREEING[personality];
  if (response.kind === 'counter')
    return (isOpenRequest(terms) ? PRICING : COUNTERING)[personality];
  if (tradeReasons[player] === 'trade:decline-close-to-winning')
    return 'You are too close to winning. No help from me.';
  if (view.players[player]!.handCount < countCards(terms.want))
    return 'I do not even hold that many cards.';
  return PASSING[personality];
};

/**
 * What a computer player says with an offer of its own. It must not depend on what the offer is
 * for: "I want a road" would tell that the bot holds the rest of a road.
 */
export const OFFER_REMARKS: Record<Personality, string> = {
  balanced: 'Would this suit you?',
  expander: 'Care to trade? I like to keep moving.',
  cityBuilder: 'A small deal between neighbors?',
  army: 'Here are my terms. Yes or no?',
};

/** What the hand lacks to pay `cost`, as a sentence, or null when it can be paid. */
export const shortageText = (hand: ResourceCounts, cost: ResourceCounts): string | null => {
  const short = RESOURCES.filter((resource) => hand[resource] < cost[resource]);
  if (short.length === 0) return null;
  const none = short.filter((resource) => hand[resource] === 0);
  const parts = [
    ...(none.length ? [`no ${none.join(' or ')}`] : []),
    ...short
      .filter((resource) => hand[resource] > 0)
      .map((resource) => `only ${hand[resource]} ${resource}`),
  ];
  return `You have ${parts.join(' and ')}.`;
};
