import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EFFECTS } from './effects.ts';
import { createSound } from './index.ts';
import { Tape } from './tape.ts';
import type { SoundName } from './index.ts';

// Drawing every effect is heavy work, slower still while the other checks run beside it.
vi.setConfig({ testTimeout: 30_000 });

/** Stands in for every audio node: any method call returns another node, and starts are counted. */
let started = 0;
let contexts = 0;

const fakeNode = (): object => ({
  gain: { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
  frequency: { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
  connect: fakeNode,
  start: () => started++,
  stop: vi.fn(),
});

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  createGain = fakeNode;
  createConvolver = fakeNode;
  createBufferSource = fakeNode;
  createBiquadFilter = fakeNode;
  createBuffer = (_: number, length: number) => ({
    length,
    copyToChannel: vi.fn(),
  });
  close = async () => void (this.state = 'closed');
  resume = async () => void (this.state = 'running');
  constructor() {
    contexts++;
  }
}

describe('the drawn effects', () => {
  it.each(Object.entries(EFFECTS))(
    '%s is heard, and ends in silence',
    (_, { length, level, draw }) => {
      for (const pace of [0, 1.6]) {
        const tape = new Tape(22050, length(pace));
        draw(tape, pace);
        tape.level(level);
        const { samples } = tape;
        expect(samples.every(Number.isFinite)).toBe(true);
        expect(samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)).toBeCloseTo(
          level,
        );
        // A sound that is cut off ends with a click.
        const tail = samples
          .slice(-60)
          .reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
        expect(tail).toBeLessThan(level * 0.06);
      }
    },
  );
});

describe('sound', () => {
  let page: EventTarget;

  beforeEach(() => {
    started = 0;
    contexts = 0;
    page = new EventTarget();
    vi.stubGlobal('window', page);
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is silent until it is turned on', () => {
    const sound = createSound();
    page.dispatchEvent(new Event('pointerdown'));
    sound.play('dice');
    expect(contexts).toBe(0);
  });

  it('opens no audio before a user gesture, even when enabled', () => {
    const sound = createSound();
    sound.setEnabled(true);
    sound.play('dice');
    expect(contexts).toBe(0);

    page.dispatchEvent(new Event('keydown'));
    sound.play('dice');
    sound.play('build');
    expect(contexts).toBe(1);
    expect(started).toBeGreaterThan(0);
  });

  it('plays every effect, and stops when turned off again', () => {
    const sound = createSound();
    page.dispatchEvent(new Event('pointerdown'));
    sound.setEnabled(true);
    for (const name of Object.keys(EFFECTS) as SoundName[]) {
      const before = started;
      sound.play(name);
      expect(started, name).toBeGreaterThan(before);
    }
    sound.setEnabled(false);
    const before = started;
    sound.play('victory');
    expect(started).toBe(before);
  });

  it('answers with a sound when it is switched on, and only then', () => {
    const sound = createSound();
    page.dispatchEvent(new Event('pointerdown'));
    sound.setEnabled(true);
    expect(started).toBeGreaterThan(0);
    const before = started;
    sound.setEnabled(true);
    expect(started).toBe(before);
  });

  it('starts afresh after being turned off, so nothing half-played returns', () => {
    const sound = createSound();
    page.dispatchEvent(new Event('pointerdown'));
    sound.setEnabled(true);
    sound.setEnabled(false);
    sound.setEnabled(true);
    expect(contexts).toBe(2);
  });

  it('does not throw when audio is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sound = createSound();
    page.dispatchEvent(new Event('pointerdown'));
    sound.setEnabled(true);
    expect(() => sound.play('dice')).not.toThrow();
  });
});
