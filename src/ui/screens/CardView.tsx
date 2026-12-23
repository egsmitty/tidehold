import { useEffect, useId, useRef } from 'react';
import type { DevCard, PlayerId, PlayerView } from '../../engine/types.ts';
import { DEV_CARD_EFFECTS, DEV_CARD_NAMES } from '../../shared/strings.ts';
import { DevCardIcon, Emblem } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';

/** When a card of your own can be played. `reason` is why it can't be played now, if it can't. */
export const whenPlayable = (
  card: DevCard,
  { own, activePlayer }: PlayerView,
  reason: string | null,
) => {
  if (card === 'victoryPoint') return 'It already counts. You never need to play it.';
  if (reason === null) return 'You can play it now. Only one development card a turn.';
  if (own.devCards[card] <= own.boughtThisTurn[card])
    return 'You can play this from your next turn.';
  if (activePlayer !== HUMAN) return 'You can play it on your own turn.';
  return reason;
};

/**
 * One development card held up to read: just bought, picked from your hand, or played by someone.
 * It is not modal, so carrying on with the game is enough to put it away.
 */
export const CardView = ({
  card,
  note,
  by = null,
  reason = null,
  onPlay,
  onClose,
}: {
  card: DevCard;
  /** When it can be played, or who played it. */
  note: string;
  by?: PlayerId | null;
  /** Why it can't be played now. */
  reason?: string | null;
  /** Absent for cards that are never played from here. */
  onPlay?: () => void;
  onClose: () => void;
}) => {
  const section = useRef<HTMLElement>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    const before = document.activeElement;
    section.current!.querySelector<HTMLElement>('[data-first]')!.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, []);

  const canPlay = onPlay !== undefined && reason === null;
  return (
    <section
      ref={section}
      className="card-view"
      role="dialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="card-face">
        <DevCardIcon card={card} size={120} />
        <h2 id={titleId}>{DEV_CARD_NAMES[card]}</h2>
        <div id={textId}>
          <p>{DEV_CARD_EFFECTS[card]}</p>
          <p className="card-note">
            {by !== null && <Emblem player={by} size={26} />}
            {by === null ? note : `${nameOf(by)} played this. ${note}`}
          </p>
        </div>
      </div>
      <div className="button-row">
        {onPlay && (
          <ActionButton
            className="button button-big button-primary"
            reason={reason}
            first={canPlay}
            onClick={onPlay}
          >
            Play {DEV_CARD_NAMES[card]}
          </ActionButton>
        )}
        <ActionButton
          className="button button-big"
          shortcut="Esc"
          first={!canPlay}
          onClick={onClose}
        >
          Close
        </ActionButton>
      </div>
    </section>
  );
};
