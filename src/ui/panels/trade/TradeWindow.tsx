import { useEffect, useId, useRef, type ReactNode } from 'react';
import { slideFrom } from '../../motion/slideFrom.ts';
import '../../styles/trade.css';

interface TradeWindowProps {
  title: string;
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
 * The trading table. It covers the near half of the sea, so the far half of the island and your
 * hand stay in view. Focus moves in when it opens and back when it closes.
 */
export const TradeWindow = ({ title, mark, tools, onClose, from, children }: TradeWindowProps) => {
  const section = useRef<HTMLElement>(null);
  const titleId = useId();

  useEffect(() => {
    const before = document.activeElement;
    const element = section.current!;
    const first = element.querySelector<HTMLElement>('[data-first]') ?? element;
    first.focus({ preventScroll: true });
    if (from) slideFrom(element, from);
    return () => {
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, [from]);

  return (
    <section
      ref={section}
      className={from ? 'trade-window is-handed' : 'trade-window'}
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
          <button type="button" className="button trade-close" onClick={onClose}>
            Close <kbd aria-hidden="true">Esc</kbd>
          </button>
        )}
      </header>
      {children}
    </section>
  );
};
