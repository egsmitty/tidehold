const SLIDE_MS = 420;

/** Slides an element into place from the thing marked data-anchor={anchor}. */
export const slideFrom = (element: HTMLElement, anchor: string): void => {
  const style = getComputedStyle(document.documentElement);
  const tempo = Number(style.getPropertyValue('--tempo') || 1);
  const start = document.querySelector(`[data-anchor="${anchor}"]`)?.getBoundingClientRect();
  if (tempo === 0 || !start) return;
  const end = element.getBoundingClientRect();
  const x = start.left + start.width / 2 - (end.left + end.width / 2);
  const y = start.top + start.height / 2 - (end.top + end.height / 2);
  element.animate(
    [
      { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.25) rotate(-6deg)` },
      { offset: 0.25, opacity: 1 },
      { opacity: 1, transform: 'none' },
    ],
    { duration: SLIDE_MS * tempo, easing: 'cubic-bezier(0.2, 0.75, 0.3, 1)' },
  );
};
