import { useEffect, useRef, type RefObject } from 'react';

/**
 * Focus for a dialog that is not modal. On opening it goes to the element marked data-first, or to
 * the dialog itself; on closing it goes back to where it was, if that is still on the page.
 */
export const useDialogFocus = <T extends HTMLElement>(): RefObject<T | null> => {
  const dialog = useRef<T>(null);
  useEffect(() => {
    const before = document.activeElement;
    const element = dialog.current!;
    const first = element.querySelector<HTMLElement>('[data-first]') ?? element;
    first.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, []);
  return dialog;
};
