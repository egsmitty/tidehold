import { emptyCounts, nextFloat, nextInt, RESOURCES, tradingOver } from '../src/engine/index.ts';
import type { Action, PlayerView, ResourceCounts, Rng, TradeTerms } from '../src/engine/index.ts';

const OFFER_CHANCE = 0.15;
const COUNTER_CHANCE = 0.25;

/** One or two cards the viewer holds, against one or two of another resource. */
const randomSwap = (hand: ResourceCounts, rng: Rng) => {
  const held = RESOURCES.filter((resource) => hand[resource] > 0);
  if (held.length === 0) return null;
  const mine = held[nextInt(rng, held.length)]!;
  const others = RESOURCES.filter((resource) => resource !== mine);
  const paid = emptyCounts();
  const received = emptyCounts();
  paid[mine] = 1 + nextInt(rng, Math.min(2, hand[mine]));
  received[others[nextInt(rng, others.length)]!] = 1 + nextInt(rng, 2);
  return { paid, received };
};

/**
 * The random bots only choose from the listed actions, which leaves out offers and counters.
 * Check runs add some here, so that trading is exercised as well. Returns null for "no trade now".
 */
export const fuzzTrade = (view: PlayerView, rng: Rng): Action | null => {
  const { phase, viewer, own } = view;
  const mayOffer =
    (phase.kind === 'actions' && view.activePlayer === viewer && !tradingOver(view)) ||
    (phase.kind === 'marketDay' && phase.queue[0] === viewer);
  const mayCounter =
    phase.kind === 'tradePending' && phase.offerer !== viewer && phase.responses[viewer] === null;
  if (!mayOffer && !mayCounter) return null;
  if (nextFloat(rng) >= (mayOffer ? OFFER_CHANCE : COUNTER_CHANCE)) return null;

  const swap = randomSwap(own.hand, rng);
  if (!swap) return null;
  if (mayOffer) {
    const terms: TradeTerms = { give: swap.paid, want: swap.received };
    return { player: viewer, type: 'offerTrade', terms };
  }
  // Counters are written from the offering player's side.
  const terms: TradeTerms = { give: swap.received, want: swap.paid };
  return { player: viewer, type: 'respondTrade', response: { kind: 'counter', terms } };
};
