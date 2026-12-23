import { useEffect, useRef } from 'react';

/** A button that can't be used has no use for the key either, so the shortcut gets it. */
const USES_KEYS = 'button:not([aria-disabled]), [role=button], summary, a';

/**
 * Runs the handler for a key press anywhere on the page. Keys are left alone while typing, while
 * a modal dialog is open, and when a button or board spot has already dealt with them.
 */
export const useShortcuts = (handlers: Partial<Record<string, () => void>>): void => {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat || document.querySelector('dialog[open]')) return;
      const target = event.target as Element;
      if (target.closest('input:not([type=radio], [type=checkbox]), textarea, select')) return;
      const pressesTarget = event.key === 'Enter' || event.key === ' ';
      if (pressesTarget && target.closest(USES_KEYS)) return;
      // Space ticks a radio button or checkbox. Enter means nothing to them.
      if (event.key === ' ' && target.closest('input')) return;
      const handler = latest.current[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
};
