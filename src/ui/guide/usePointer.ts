import { useEffect } from 'react';

/** Marks what the guide is talking about. The styles draw a glowing frame around it. */
export const usePointer = (selector: string | null): void => {
  // After every render, because the thing itself may have only just appeared.
  useEffect(() => {
    const target = selector && document.querySelector(selector);
    if (!target) return;
    target.setAttribute('data-pointed', '');
    return () => target.removeAttribute('data-pointed');
  });
};
