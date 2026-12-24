import { countCards } from '../../engine/index.ts';
import {
  RESOURCES,
  type Action,
  type GameEvent,
  type Phase,
  type TradeTerms,
} from '../../engine/types.ts';

/** Everyone has to answer an offer before the game goes on, so people get only a few. */
export const OFFERS_PER_TURN = 3;
/** On each side of an offer or a counter. */
export const MOST_CARDS = 4;

const sameTerms = (a: TradeTerms, b: TradeTerms) =>
  RESOURCES.every((r) => a.give[r] === b.give[r] && a.want[r] === b.want[r]);

/**
 * Manners for trading among people, on top of the rules: no endless, giant or repeated offers.
 * `events` may be anyone's view of the game, as offers are never secret. Returns why not, or null.
 */
export const offerProblem = (
  events: readonly GameEvent[],
  phase: Phase,
  action: Action,
): string | null => {
  const terms =
    action.type === 'offerTrade'
      ? action.terms
      : action.type === 'respondTrade' && action.response.kind === 'counter'
        ? action.response.terms
        : null;
  if (!terms) return null;
  if (Math.max(countCards(terms.give), countCards(terms.want)) > MOST_CARDS)
    return `Online, each side of a trade has at most ${MOST_CARDS} cards.`;
  // On a market day everyone has one offer anyway.
  if (action.type !== 'offerTrade' || phase.kind === 'marketDay') return null;

  const turn = events.slice(events.findLastIndex(({ type }) => type === 'turnStarted') + 1);
  let offers = 0;
  let failed: TradeTerms[] = [];
  for (const event of turn) {
    if (event.type === 'tradeOffered' && event.player === action.player) {
      offers++;
      failed.push(event.terms);
    } else if (event.type === 'traded' && event.player === action.player)
      failed = failed.slice(0, -1);
  }
  if (offers >= OFFERS_PER_TURN)
    return `You have made ${OFFERS_PER_TURN} offers this turn. That is the most online.`;
  return failed.some((old) => sameTerms(old, terms))
    ? 'You already offered that this turn. Change something.'
    : null;
};
