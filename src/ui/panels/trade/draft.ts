import { countCards, emptyCounts } from '../../../engine/index.ts';
import { RESOURCES, type Resource, type ResourceCounts } from '../../../engine/types.ts';
import { MOST_TO_ASK, type MyTerms } from '../terms.ts';

/** What the cards on the table are for. */
export type Way = 'offer' | 'request' | 'supply' | 'counter';
export type Side = keyof MyTerms;

/** The most piles on either side: cards of one resource always share a pile. */
export const pilesPerSide = ({ iGive, iGet }: MyTerms): number =>
  Math.max(...[iGive, iGet].map((side) => RESOURCES.filter((r) => side[r] > 0).length));

/** The cards laid out so far, before anyone else sees them. */
export interface Draft extends MyTerms {
  way: Way;
}

export const emptyDraft = (way: Way = 'offer'): Draft => ({
  way,
  iGive: emptyCounts(),
  iGet: emptyCounts(),
});

const only = (resource: Resource, count: number): ResourceCounts => ({
  ...emptyCounts(),
  [resource]: count,
});

const without = (cards: ResourceCounts, resource: Resource): ResourceCounts => ({
  ...cards,
  [resource]: 0,
});

/** Lays down one card, or for the supply the whole price. */
export const giveCard = (
  draft: Draft,
  resource: Resource,
  hand: ResourceCounts,
  rates: ResourceCounts,
): Draft => {
  // A trade can't have the same resource on both sides, so the newest choice wins.
  const iGet = without(draft.iGet, resource);
  if (draft.way === 'supply') return { ...draft, iGet, iGive: only(resource, rates[resource]) };
  const count = Math.min(hand[resource], draft.iGive[resource] + 1);
  return {
    // Giving something turns a request into an offer.
    way: draft.way === 'request' ? 'offer' : draft.way,
    iGet,
    iGive: { ...draft.iGive, [resource]: count },
  };
};

export const getCard = (draft: Draft, resource: Resource): Draft => {
  const iGive = without(draft.iGive, resource);
  if (draft.way === 'supply') return { ...draft, iGive, iGet: only(resource, 1) };
  const count = Math.min(MOST_TO_ASK, draft.iGet[resource] + 1);
  return { ...draft, iGive, iGet: { ...draft.iGet, [resource]: count } };
};

export const takeBack = (draft: Draft, side: Side, resource: Resource): Draft => {
  const left = draft.way === 'supply' ? 0 : Math.max(0, draft[side][resource] - 1);
  return { ...draft, [side]: { ...draft[side], [resource]: left } };
};

/** Asks for exactly these cards. */
export const aimFor = (draft: Draft, wanted: ResourceCounts): Draft => {
  const iGive = { ...draft.iGive };
  for (const resource of RESOURCES) if (wanted[resource] > 0) iGive[resource] = 0;
  return { ...draft, iGive, iGet: wanted };
};

/** Starts a counter from an offer, with no more laid down than the hand can pay. */
export const counterDraft = ({ iGive, iGet }: MyTerms, hand: ResourceCounts): Draft => {
  const payable = emptyCounts();
  for (const resource of RESOURCES) payable[resource] = Math.min(iGive[resource], hand[resource]);
  return { way: 'counter', iGive: payable, iGet };
};

/** Another way to trade keeps what you want, and the cards you give as long as they make sense. */
export const changeWay = (draft: Draft, way: Way): Draft => {
  if (way === 'supply') {
    const wanted = RESOURCES.find((resource) => draft.iGet[resource] > 0);
    return { way, iGive: emptyCounts(), iGet: wanted ? only(wanted, 1) : emptyCounts() };
  }
  return { ...draft, way, iGive: way === 'request' ? emptyCounts() : draft.iGive };
};

/** Puts earlier terms back on the table. Terms that give nothing were a request. */
export const draftFrom = (
  terms: MyTerms,
  way: Way = countCards(terms.iGive) === 0 ? 'request' : 'offer',
): Draft => ({ ...terms, way });
