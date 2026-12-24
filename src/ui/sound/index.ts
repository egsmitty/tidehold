import { Tape, roomEcho } from './tape.ts';
import { EFFECTS, type SoundName } from './effects.ts';

export type { SoundName } from './effects.ts';

export interface Sound {
  setEnabled(on: boolean): void;
  /** `pace` stretches effects that go with a movement; 0 when nothing moves. */
  play(name: SoundName, pace?: number): void;
}

const MASTER_VOLUME = 0.7;
const ECHO = 0.35;
const TAKES = 3;
/** Samples a second: enough for the brightest coin, and a third less work than usual. */
const RATE = 32_000;
const LONG: ReadonlySet<SoundName> = new Set(['victory', 'start', 'alarm', 'turn']);
const GESTURES = ['pointerdown', 'keydown'] as const;

/**
 * Sound effects, off until enabled. Browsers block audio that starts before the player has
 * clicked or pressed a key, so the audio context is created by the first effect after that.
 */
export const createSound = (): Sound => {
  let enabled = false;
  let audio: { context: AudioContext; out: GainNode } | null = null;
  /** Drawing takes a few milliseconds, so what has been drawn is kept: some takes of each. */
  const takes = new Map<string, AudioBuffer[]>();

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
    const echo = context.createBuffer(1, context.sampleRate, context.sampleRate);
    echo.copyToChannel(roomEcho(context.sampleRate), 0);
    const room = context.createConvolver();
    room.buffer = echo;
    const wet = context.createGain();
    wet.gain.value = ECHO;
    out.connect(room).connect(wet).connect(context.destination);
    return { context, out };
  };

  /** No two throws of the dice sound the same. */
  const takeOf = (context: AudioContext, name: SoundName, asked: number): AudioBuffer => {
    const { length, level, draw, paced } = EFFECTS[name];
    const pace = paced ? asked : 1;
    const key = `${name} ${pace}`;
    const drawn = takes.get(key) ?? [];
    if (drawn.length === TAKES || (drawn.length > 0 && LONG.has(name)))
      return drawn[Math.floor(Math.random() * drawn.length)]!;
    const tape = new Tape(RATE, length(pace));
    draw(tape, pace);
    tape.level(level);
    const take = context.createBuffer(1, tape.samples.length, RATE);
    take.copyToChannel(tape.samples, 0);
    takes.set(key, [...drawn, take]);
    return take;
  };
  /** The long ones take a while to draw, so that is done in a quiet moment, before they are due. */
  const prepare = (context: AudioContext) => {
    [...LONG].forEach((name, i) =>
      setTimeout(
        () => {
          if (context.state !== 'closed') takeOf(context, name, 1);
        },
        400 + i * 400,
      ),
    );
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
        if (!audio) {
          audio = openAudio();
          prepare(audio.context);
        }
        const { context, out } = audio;
        if (context.state === 'suspended') void context.resume();
        const source = context.createBufferSource();
        source.buffer = takeOf(context, name, pace);
        source.connect(out);
        source.start();
      } catch (error) {
        // A missing audio device must never interrupt the game.
        console.warn('Sound is unavailable', error);
        enabled = false;
      }
    },
  };
  return sound;
};
