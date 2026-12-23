import { useState } from 'react';
import { supplyRates } from '../../../engine/index.ts';
import { RESOURCES, type Resource, type ResourceCounts } from '../../../engine/types.ts';
import { RESOURCE_NAMES } from '../../../shared/strings.ts';
import { HUMAN, type GameController, type GameSnapshot } from '../../game/controller.ts';
import { myView, type MyTerms } from '../terms.ts';
import {
  aimFor,
  changeWay,
  counterDraft,
  draftFrom,
  emptyDraft,
  getCard,
  giveCard,
  takeBack,
  type Draft,
  type Side,
  type Way,
} from './draft.ts';

/** Lets cards be clicked in the tray's hand, to trade them or to discard them. */
export interface HandPick {
  /** The hand the cards come from. A card still flying to the tray is already in it. */
  hand: ResourceCounts;
  /** Cards already chosen. They no longer lie in the hand. */
  taken: ResourceCounts;
  label: (resource: Resource) => string;
  /** Why this card can't be chosen, or null when it can. */
  reason: (resource: Resource) => string | null;
  pick: (resource: Resource) => void;
}

/** Which kind of trade window belongs on the screen, if any. */
type Stage = 'compose' | 'incoming' | 'answers' | null;

const stageOf = ({ view, yourMove }: GameSnapshot, open: boolean): Stage => {
  const { phase } = view;
  if (!yourMove) return null;
  if (phase.kind === 'marketDay') return 'compose';
  if (phase.kind === 'actions') return open ? 'compose' : null;
  if (phase.kind !== 'tradePending') return null;
  return phase.offerer === HUMAN ? 'answers' : 'incoming';
};

/**
 * What lies on the trading table. The game screen holds it, because the tray's hand and the trade
 * window both lay cards on it. `open` says whether the player has opened the Trade tool.
 */
export const useTradeDesk = (snapshot: GameSnapshot, controller: GameController, open: boolean) => {
  const { view, legal } = snapshot;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const stage = stageOf(snapshot, open);
  const countering = stage === 'incoming' && draft.way === 'counter';
  const { hand } = view.own;
  const rates = supplyRates(view, HUMAN);

  const giveReason = (resource: Resource): string | null => {
    const name = RESOURCE_NAMES[resource];
    if (draft.way === 'supply') {
      if (legal.some((action) => action.type === 'supplyTrade' && action.give === resource))
        return null;
      const want = RESOURCES.find((other) => other !== resource)!;
      return controller.whyNot({ player: HUMAN, type: 'supplyTrade', give: resource, want });
    }
    if (hand[resource] === 0) return `You have no ${name}.`;
    return draft.iGive[resource] < hand[resource] ? null : `All your ${name} is on the table.`;
  };
  const give = (resource: Resource) => setDraft(giveCard(draft, resource, hand, rates));

  const handPick: HandPick | null =
    stage === 'compose' || countering
      ? {
          hand,
          taken: draft.iGive,
          label: (resource) =>
            `Give ${draft.way === 'supply' ? rates[resource] : 1} ${RESOURCE_NAMES[resource]}`,
          reason: giveReason,
          pick: give,
        }
      : null;

  return {
    stage,
    draft,
    rates,
    countering,
    hand: handPick,
    give,
    giveReason,
    get: (resource: Resource) => setDraft(getCard(draft, resource)),
    takeBack: (side: Side, resource: Resource) => setDraft(takeBack(draft, side, resource)),
    aim: (wanted: ResourceCounts) => setDraft(aimFor(draft, wanted)),
    changeWay: (way: Way) => setDraft(changeWay(draft, way)),
    /** Lays out earlier terms, to change them. */
    layOut: (terms: MyTerms, way?: Way) => setDraft(draftFrom(terms, way)),
    /** Starts a counter from the offer that is waiting for an answer. */
    counter: () => {
      if (!countering && view.phase.kind === 'tradePending')
        setDraft(counterDraft(myView(view.phase.terms, false), hand));
    },
    clear: () => setDraft(emptyDraft()),
  };
};

export type TradeDesk = ReturnType<typeof useTradeDesk>;
