import { useId } from 'react';
import { countCards } from '../../engine/index.ts';
import { RESOURCES, type Action } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { ResourceCard } from '../components/Cards.tsx';
import { useDialogFocus } from '../components/useDialogFocus.ts';
import { HUMAN } from '../game/controller.ts';
import type { PanelProps } from './types.ts';
import type { Discard } from './useDiscard.ts';

type DiscardBarProps = Pick<PanelProps, 'controller' | 'act'> & { discard: Discard };

/** Lies just above the hand, where the cards to give up are clicked. */
export const DiscardBar = ({ controller, act, discard }: DiscardBarProps) => {
  const bar = useDialogFocus<HTMLElement>();
  const titleId = useId();
  const { owed, cards, takeBack } = discard;
  const action: Action = { player: HUMAN, type: 'discard', cards };
  return (
    <section
      ref={bar}
      className="discard-bar"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <h2 id={titleId} aria-live="polite">
        Discard {owed}: <b>{countCards(cards)} chosen</b>
      </h2>
      <div className="discard-chosen">
        {countCards(cards) === 0 && <p>A 7 was rolled. Click cards in your hand below.</p>}
        {RESOURCES.filter((resource) => cards[resource] > 0).map((resource) => (
          <button
            key={resource}
            type="button"
            className="discard-card"
            aria-label={`Keep 1 ${RESOURCE_NAMES[resource]} after all, ${cards[resource]} chosen`}
            onClick={() => {
              // With its last card the button goes away. The focus must not go with it.
              if (cards[resource] === 1) bar.current?.focus();
              takeBack(resource);
            }}
          >
            <b>{cards[resource]}</b>
            <ResourceCard resource={resource} size={24} />
          </button>
        ))}
      </div>
      <ActionButton
        className="button button-primary button-big"
        reason={controller.whyNot(action)}
        onClick={() => act(action)}
      >
        Discard
      </ActionButton>
    </section>
  );
};
