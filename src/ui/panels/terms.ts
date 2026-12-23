import {
  SUPPLY_PER_RESOURCE,
  countCards,
  isOpenRequest,
  type TradeResponse,
  type TradeTerms,
} from '../../engine/index.ts';
import { RESOURCES, type Action, type PlayerId, type ResourceCounts } from '../../engine/types.ts';
import type { Personality, TradeReason } from '../../bots/index.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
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
  cityBuilder: 'Good. That will build something.',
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

/** The bot's own reason, in its own words. These labels never depend on a secret. */
const REASONS: Partial<Record<TradeReason, string>> = {
  'trade:accept-unlocks-build': 'Deal. That lets me build.',
  'trade:accept-good-value': 'Deal. A fair swap.',
  'trade:decline-close-to-winning': 'You are too close to winning. No help from me.',
  'trade:decline-supply-is-better': 'The supply gives me a better price.',
  'trade:decline-helps-them-more': 'That helps you more than me.',
};

/**
 * What a computer player says with its answer. It comes from its own stated reason, or else from
 * what everyone can see, so a remark never gives away a hand. Otherwise a "no" stays vague.
 */
export const remarkFor = (
  response: TradeResponse,
  player: PlayerId,
  { view, opponents, tradeReasons }: GameSnapshot,
  terms: TradeTerms,
): string => {
  const { personality } = opponents[player]!;
  if (response.kind === 'counter')
    return (isOpenRequest(terms) ? PRICING : COUNTERING)[personality];
  const reason = tradeReasons[player];
  const stated = reason && REASONS[reason];
  if (stated) return stated;
  if (response.kind === 'accept') return AGREEING[personality];
  if (view.players[player]!.handCount < countCards(terms.want))
    return 'I do not even hold that many cards.';
  if (!reason && view.players[HUMAN]!.visiblePoints >= view.config.targetPoints - 2)
    return REASONS['trade:decline-close-to-winning']!;
  return PASSING[personality];
};

const OFFER_REMARKS: Partial<Record<TradeReason, string>> = {
  'trade:offer-for-settlement': 'I have a settlement in mind.',
  'trade:offer-for-road': 'I want to build a road.',
  'trade:offer-for-city': 'I am working on a city.',
  'trade:offer-for-card': 'I would like to buy a card.',
};

/** What a computer player says with an offer of its own, if it gave a reason. */
export const offerRemark = (reason: TradeReason | null | undefined): string | undefined =>
  reason ? OFFER_REMARKS[reason] : undefined;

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
