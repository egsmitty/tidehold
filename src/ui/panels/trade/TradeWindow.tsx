import { useEffect, useId, type CSSProperties, type ReactNode } from 'react';
import { useDialogFocus } from '../../components/useDialogFocus.ts';
import { slideFrom } from '../../motion/slideFrom.ts';
import { RESOURCES } from '../../../engine/types.ts';
import '../../styles/trade.css';

interface TradeWindowProps {
  title: string;
  /** How many piles of cards each side has room for. This decides the width. */
  slots?: number;
  /** Stands before the title, such as the emblem of whoever made the offer. */
  mark?: ReactNode;
  /** Stands beside the title. */
  tools?: ReactNode;
  /** Omit when the game waits for an answer. */
  onClose?: () => void;
  /** The data-anchor it comes from, when somebody hands it over. */
  from?: string;
  children: ReactNode;
}

/**
 * The trading table, no wider than its cards need. It covers the near half of the sea, so the far half of the island and your
 * hand stay in view. Focus moves in when it opens and back when it closes.
 */
export const TradeWindow = ({
  title,
  slots = RESOURCES.length,
  mark,
  tools,
  onClose,
  from,
  children,
}: TradeWindowProps) => {
  const section = useDialogFocus<HTMLElement>();
  const titleId = useId();

  useEffect(() => {
    if (from) slideFrom(section.current!, from);
  }, [from, section]);

  const classes = ['trade-window', from && 'is-handed', slots < RESOURCES.length && 'is-narrow'];
  return (
    <section
      ref={section}
      className={classes.filter(Boolean).join(' ')}
      style={{ '--slots': slots } as CSSProperties}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !onClose) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="trade-head">
        {mark}
        <h2 id={titleId}>{title}</h2>
        {tools}
        {onClose && (
          <button
            type="button"
            className="button trade-close"
            aria-label="Close"
            title="Close (Esc)"
            onClick={onClose}
          >
            <svg viewBox="0 0 18 18" aria-hidden="true">
              <path d="M4 4l10 10M14 4L4 14" />
            </svg>
          </button>
        )}
      </header>
      {children}
    </section>
  );
};
