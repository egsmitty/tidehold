/**
 * Repeatable "randomness" for artwork: the same seed always draws the same trees.
 * Each call returns the next number from 0 up to 1.
 */
export const artRandom = (seed: number): (() => number) => {
  let state = (seed + 1) * 0x9e3779b1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
