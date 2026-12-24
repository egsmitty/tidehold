import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_MS, TurnClock, type Wait } from './clock.ts';

const wait = (change: Partial<Wait> = {}): Wait => ({
  limit: 60,
  turn: 'one',
  active: 1,
  question: null,
  people: [1],
  ...change,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the turn clock', () => {
  it('stands still while the others are asked, and they have a clock of their own', () => {
    const late = vi.fn();
    const clock = new TurnClock(late);
    clock.wait(wait());
    vi.advanceTimersByTime(20_000);
    clock.wait(wait({ question: 'trade', people: [0, 2] }));
    expect(clock.running()).toEqual({ players: [0, 2], left: ANSWER_MS });
    vi.advanceTimersByTime(10_000);
    // One answer does not start the clock again for the other.
    clock.wait(wait({ question: 'trade', people: [2] }));
    expect(clock.running()).toEqual({ players: [2], left: ANSWER_MS - 10_000 });
    clock.wait(wait());
    expect(clock.running()).toEqual({ players: [1], left: 40_000 });
    vi.advanceTimersByTime(39_999);
    expect(late).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(late).toHaveBeenCalledOnce();
    expect(clock.isLate(1)).toBe(true);
    clock.wait(wait({ turn: 'two', active: 2, people: [2] }));
    expect(clock.isLate(1)).toBe(false);
  });

  it('gives a short wait to someone who slept twice, until they move', () => {
    const clock = new TurnClock(() => undefined);
    for (const turn of ['a', 'b']) {
      clock.wait(wait({ turn }));
      expect(clock.running()!.left).toBe(60_000);
      vi.advanceTimersByTime(60_000);
    }
    clock.wait(wait({ turn: 'c' }));
    expect(clock.running()!.left).toBe(15_000);
    clock.awake(1);
    clock.wait(wait({ turn: 'd' }));
    expect(clock.running()!.left).toBe(60_000);
  });

  it('does nothing without a limit', () => {
    const late = vi.fn();
    const clock = new TurnClock(late);
    clock.wait(wait({ limit: 0 }));
    expect(clock.running()).toBeNull();
    vi.advanceTimersByTime(1e6);
    expect(late).not.toHaveBeenCalled();
  });
});
