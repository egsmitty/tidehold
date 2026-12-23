import type { TradeResponse, TradeTerms } from '../../engine/index.ts';
import {
  RESOURCES,
  type PlayerView,
  type PlayerId,
  type ResourceCounts,
} from '../../engine/types.ts';
import type { Personality } from '../../bots/index.ts';
import { countCards } from '../../engine/index.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { joinWords } from '../text/describe.ts';

/** A trade as the person at the screen sees it. The engine's terms are the offerer's view. */
export interface MyTerms {
  iGive: ResourceCounts;
  iGet: ResourceCounts;
}

export const myView = (terms: TradeTerms, iAmOfferer: boolean): MyTerms =>
  iAmOfferer ? { iGive: terms.give, iGet: terms.want } : { iGive: terms.want, iGet: terms.give };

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

/**
 * What a computer player says with its answer. Reasons come only from what everyone can see, so a
 * remark never gives away a hand. When no public fact explains a "no", it stays vague.
 */
export const remarkFor = (
  response: TradeResponse,
  player: PlayerId,
  personality: Personality,
  terms: TradeTerms,
  view: PlayerView,
): string => {
  if (response.kind === 'accept') return AGREEING[personality];
  if (response.kind === 'counter') return COUNTERING[personality];
  if (view.players[player]!.handCount < countCards(terms.want))
    return 'I do not even hold that many cards.';
  if (view.players[view.viewer]!.visiblePoints >= view.config.targetPoints - 2)
    return 'You are too close to winning. No help from me.';
  return PASSING[personality];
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
