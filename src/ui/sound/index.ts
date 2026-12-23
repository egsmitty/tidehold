import { EFFECTS } from './effects.ts';
import type { SoundName } from './effects.ts';

export type { SoundName } from './effects.ts';

export interface Sound {
  setEnabled(on: boolean): void;
  /** `pace` stretches effects that go with a movement; 0 when nothing moves. */
  play(name: SoundName, pace?: number): void;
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

  const sound: Sound = {
    setEnabled(on) {
      const turnedOn = on && !enabled;
      enabled = on;
      if (!on) {
        // Closed rather than paused, so that no half-played effect comes back later.
        void audio?.context.close();
        audio = null;
      }
      // An answer to the switch, and a chance to set the volume.
      if (turnedOn) sound.play('trade');
    },
    play(name, pace = 1) {
      if (!enabled || !gestured) return;
      try {
        audio ??= openAudio();
        const { context, out } = audio;
        if (context.state === 'suspended') void context.resume();
        EFFECTS[name]({ context, out, start: context.currentTime + 0.01 }, pace);
      } catch (error) {
        // A missing audio device must never interrupt the game.
        console.warn('Sound is unavailable', error);
        enabled = false;
      }
    },
  };
  return sound;
};
