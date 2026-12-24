import { describe, expect, it } from 'vitest';
import { placeBubble, type Box } from './place.ts';

const SCREEN = { width: 1280, height: 720 };
const BUBBLE = { width: 280, height: 200 };
const covers = (at: { left: number; top: number }, target: Box) =>
  at.left < target.right &&
  at.left + BUBBLE.width > target.left &&
  at.top < target.bottom &&
  at.top + BUBBLE.height > target.top;

describe('the place of the bubble', () => {
  it.each([
    ['the board', { left: 230, top: 10, right: 960, bottom: 470 }, 'right'],
    ['the players', { left: 0, top: 0, right: 228, bottom: 480 }, 'right'],
    ['the points', { left: 980, top: 100, right: 1270, bottom: 460 }, 'left'],
    ['the hand', { left: 10, top: 500, right: 360, bottom: 710 }, 'above'],
    ['the dice button', { left: 1010, top: 610, right: 1270, bottom: 710 }, 'above'],
  ])('is beside %s, not over it', (_, target, side) => {
    const place = placeBubble(target, BUBBLE, SCREEN);
    expect(place.side).toBe(side);
    expect(covers(place, target)).toBe(false);
    expect(place.left).toBeGreaterThanOrEqual(0);
    expect(place.left + BUBBLE.width).toBeLessThanOrEqual(SCREEN.width);
    expect(place.top + BUBBLE.height).toBeLessThanOrEqual(SCREEN.height);
  });

  it('stays on the screen when there is no room, or nothing to point at', () => {
    const all = { left: 0, top: 0, right: 1280, bottom: 720 };
    for (const target of [all, null]) {
      const place = placeBubble(target, BUBBLE, SCREEN);
      expect(place.side).toBeNull();
      expect(place.left + BUBBLE.width).toBeLessThanOrEqual(SCREEN.width);
      expect(place.top + BUBBLE.height).toBeLessThanOrEqual(SCREEN.height);
    }
  });
});
