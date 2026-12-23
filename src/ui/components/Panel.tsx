import { useEffect, useId, type ReactNode } from 'react';
import { slideFrom } from '../motion/slideFrom.ts';
import { useDialogFocus } from './useDialogFocus.ts';

interface PanelProps {
  title: string;
  /** Omit for a choice that has to be made before play can go on. */
  onClose?: () => void;
  /** The data-anchor it comes from, when somebody hands it over. */
  from?: string;
  children: ReactNode;
}

/**
 * A dialog docked beside the board, which stays visible and usable: you often need to look at it
 * to decide a trade or a discard. Focus moves in when it opens and back when it closes.
 */
export const Panel = ({ title, onClose, from, children }: PanelProps) => {
  const section = useDialogFocus<HTMLElement>();
  const titleId = useId();

  useEffect(() => {
    if (from) slideFrom(section.current!, from);
  }, [from, section]);

  return (
    <section
      ref={section}
      className={from ? 'panel is-handed' : 'panel'}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !onClose) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="panel-head">
        <h2 id={titleId}>{title}</h2>
        {onClose && (
          <button type="button" className="button button-small" onClick={onClose}>
            Close
          </button>
        )}
      </header>
      {children}
    </section>
  );
};
