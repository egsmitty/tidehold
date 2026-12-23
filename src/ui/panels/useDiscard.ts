import { useState } from 'react';
import { countCards, emptyCounts } from '../../engine/index.ts';
import type { Resource } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import type { HandPick } from './trade/useTradeDesk.ts';

/** The cards chosen to give up after a 7. They are clicked in the tray and listed in the bar. */
export const useDiscard = ({ view }: GameSnapshot) => {
  const [cards, setCards] = useState(emptyCounts);
  const { phase } = view;
  const { hand } = view.own;
  const owed = phase.kind === 'discarding' ? phase.owed[HUMAN]! : 0;
  const move = (resource: Resource, change: 1 | -1) =>
    setCards({ ...cards, [resource]: cards[resource] + change });

  const pick: HandPick = {
    hand,
    taken: cards,
    label: (resource) =>
      `Discard 1 ${RESOURCE_NAMES[resource]}, ${hand[resource] - cards[resource]} left`,
    reason: (resource) => {
      if (countCards(cards) === owed) return 'You have chosen enough.';
      const name = RESOURCE_NAMES[resource];
      if (hand[resource] === 0) return `You have no ${name}.`;
      return cards[resource] < hand[resource] ? null : `You are giving up all your ${name}.`;
    },
    pick: (resource) => move(resource, 1),
  };

  return {
    owed,
    cards,
    pick,
    takeBack: (resource: Resource) => move(resource, -1),
    clear: () => setCards(emptyCounts()),
  };
};

export type Discard = ReturnType<typeof useDiscard>;
