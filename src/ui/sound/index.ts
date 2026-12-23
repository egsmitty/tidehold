import { EFFECTS } from './effects.ts';
import type { SoundName } from './effects.ts';

export type { SoundName } from './effects.ts';

export interface Sound {
  setEnabled(on: boolean): void;
  play(name: SoundName): void;
}

const MASTER_VOLUME = 0.5;
const GESTURES = ['pointerdown', 'keydown'] as const;

/**
 * Sound effects, off until enabled. Browsers block audio that starts before the player has
 * clicked or pressed a key, so the audio context is created by the first effect after that.
 */
export const createSound = (): Sound => {
  let enabled = false;
  let audio: { context: AudioContext; out: GainNode } | null = null;

  // Already true when this is created inside a click handler, whose pointerdown has passed.
  let gestured = navigator.userActivation?.hasBeenActive ?? false;
  const onGesture = () => {
    gestured = true;
    for (const type of GESTURES) window.removeEventListener(type, onGesture, true);
  };
  if (!gestured) {
    for (const type of GESTURES) window.addEventListener(type, onGesture, true);
  }

  const openAudio = () => {
    const context = new AudioContext();
    const out = context.createGain();
    out.gain.value = MASTER_VOLUME;
    out.connect(context.destination);
    return { context, out };
  };

  return {
    setEnabled(on) {
      enabled = on;
      if (!on) void audio?.context.suspend();
    },
    play(name) {
      if (!enabled || !gestured) return;
      try {
        audio ??= openAudio();
        const { context, out } = audio;
        if (context.state === 'suspended') void context.resume();
        EFFECTS[name]({ context, out, start: context.currentTime + 0.01 });
      } catch (error) {
        // A missing audio device must never interrupt the game.
        console.warn('Sound is unavailable', error);
        enabled = false;
      }
    },
  };
};
