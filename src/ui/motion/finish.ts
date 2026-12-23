/** Jumps every animation that has an end to that end. Loops, such as the sea, carry on. */
export const finishAnimations = (): void => {
  for (const animation of document.getAnimations())
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
};
