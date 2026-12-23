import { describe, expect, it } from 'vitest';
import { countCards, emptyCounts } from '../../../engine/index.ts';
import { RESOURCES, type ResourceCounts } from '../../../engine/types.ts';
import { MOST_TO_ASK } from '../terms.ts';
import {
  aimFor,
  changeWay,
  counterDraft,
  emptyDraft,
  getCard,
  giveCard,
  takeBack,
} from './draft.ts';

const cards = (some: Partial<ResourceCounts>): ResourceCounts => ({ ...emptyCounts(), ...some });
const hand = cards({ wood: 4, sheep: 1 });
const rates = cards({ wood: 4, brick: 4, sheep: 2, wheat: 4, rock: 4 });
const offer = emptyDraft('offer');

describe('cards on the trading table', () => {
  it('gives one card at a time, never more than the hand holds', () => {
    let draft = giveCard(offer, 'wood', hand, rates);
    expect(draft.iGive).toEqual(cards({ wood: 1 }));
    for (let i = 0; i < 9; i++) draft = giveCard(draft, 'wood', hand, rates);
    expect(draft.iGive).toEqual(cards({ wood: 4 }));
  });

  it('asks for up to the same number of every resource', () => {
    for (const resource of RESOURCES) {
      let draft = offer;
      for (let i = 0; i < 30; i++) draft = getCard(draft, resource);
      expect(draft.iGet[resource]).toBe(MOST_TO_ASK);
    }
  });

  it('never holds a resource on both sides', () => {
    const given = giveCard(offer, 'wood', hand, rates);
    const asked = getCard(given, 'wood');
    expect(asked).toMatchObject({ iGive: cards({}), iGet: cards({ wood: 1 }) });
    expect(giveCard(asked, 'wood', hand, rates)).toEqual(given);
    expect(aimFor(given, cards({ wood: 1, brick: 1 })).iGive).toEqual(cards({}));
  });

  it('turns a request into an offer once something is given', () => {
    const request = getCard(emptyDraft('request'), 'rock');
    expect(giveCard(request, 'wood', hand, rates)).toEqual({
      way: 'offer',
      iGive: cards({ wood: 1 }),
      iGet: cards({ rock: 1 }),
    });
  });

  it('pays the supply its whole price for one card', () => {
    const paid = giveCard(emptyDraft('supply'), 'wood', hand, rates);
    expect(paid.iGive).toEqual(cards({ wood: 4 }));
    expect(giveCard(paid, 'sheep', hand, rates).iGive).toEqual(cards({ sheep: 2 }));
    expect(getCard(getCard(paid, 'rock'), 'brick').iGet).toEqual(cards({ brick: 1 }));
    expect(takeBack(paid, 'iGive', 'wood').iGive).toEqual(cards({}));
  });

  it('starts a counter with no more than the hand can pay', () => {
    const offered = { iGive: cards({ sheep: 2, brick: 1 }), iGet: cards({ rock: 1 }) };
    expect(counterDraft(offered, hand)).toEqual({
      way: 'counter',
      iGive: cards({ sheep: 1 }),
      iGet: cards({ rock: 1 }),
    });
  });

  it('keeps what you want when you try another way to trade', () => {
    const draft = getCard(getCard(giveCard(offer, 'wood', hand, rates), 'rock'), 'rock');
    expect(changeWay(draft, 'request')).toMatchObject({ iGive: cards({}), iGet: draft.iGet });
    expect(countCards(changeWay(draft, 'supply').iGet)).toBe(1);
    expect(changeWay(changeWay(draft, 'request'), 'offer').iGet).toEqual(draft.iGet);
  });
});
