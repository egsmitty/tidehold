/** Moves the focus somewhere sensible without the tip there popping up, as nobody asked for it. */
export const focusQuietly = (element: HTMLElement | null | undefined): void => {
  element?.focus({ preventScroll: true });
  document.documentElement.dataset.focus = 'spent';
};

/**
 * A tooltip has done its job once its button is used, and must not linger over the table just
 * because the pointer or the focus is still there. Hover tips come back when the pointer moves,
 * focus tips when focus reaches another control. The stylesheet reads the two attributes.
 */
export const quietTipsAfterUse = (): (() => void) => {
  const { dataset } = document.documentElement;
  let used: Element | null = null;
  let at = { x: 0, y: 0 };

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest('button');
    // Clicking a button that can't be used is a way of asking why, so its tip stays.
    if (!button || button.ariaDisabled === 'true') return;
    used = button;
    at = { x: event.clientX, y: event.clientY };
    dataset.pointer = 'still';
    dataset.focus = 'spent';
  };
  const onMove = ({ clientX, clientY }: PointerEvent) => {
    // Browsers also report a "move" when the page shifts under a resting pointer.
    if (clientX !== at.x || clientY !== at.y) delete dataset.pointer;
  };
  const onFocus = ({ target }: FocusEvent) => {
    // A panel that closes gives the focus back to the used button, which nobody asked about.
    if (target === used) dataset.focus = 'spent';
    else delete dataset.focus;
  };
  const onKeyDown = ({ key }: KeyboardEvent) => {
    if (key === 'Tab') used = null;
  };
  addEventListener('click', onClick, true);
  addEventListener('pointermove', onMove);
  addEventListener('focusin', onFocus);
  addEventListener('keydown', onKeyDown, true);
  return () => {
    removeEventListener('click', onClick, true);
    removeEventListener('pointermove', onMove);
    removeEventListener('focusin', onFocus);
    removeEventListener('keydown', onKeyDown, true);
  };
};
