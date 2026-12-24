/**
 * Every effect is built from two ingredients: a pitched tone and a burst of filtered noise,
 * each with a fast attack and a fading tail. No audio files are needed.
 */

export type SoundName =
  'dice' | 'build' | 'trade' | 'robber' | 'victory' | 'card' | 'shuffle' | 'start';

/** Where an effect is drawn: a context, the node to play into and the moment to start. */
interface Stage {
  context: BaseAudioContext;
  out: AudioNode;
  start: number;
}

const ATTACK = 0.005;
/** Exponential fades can't reach zero, so they end just below hearing. */
const SILENCE = 0.0001;

/** A gain node that rises quickly to `volume` and fades out over `length` seconds. */
const envelope = ({ context, out }: Stage, at: number, length: number, volume: number) => {
  const gain = context.createGain();
  gain.gain.setValueAtTime(SILENCE, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + ATTACK);
  gain.gain.exponentialRampToValueAtTime(SILENCE, at + length);
  gain.connect(out);
  return gain;
};

interface Tone {
  delay?: number;
  from: number;
  /** Glides to this pitch; stays put when left out. */
  to?: number;
  length: number;
  volume: number;
  wave?: OscillatorType;
}

const tone = (stage: Stage, { delay = 0, from, to = from, length, volume, wave }: Tone) => {
  const at = stage.start + delay;
  const oscillator = stage.context.createOscillator();
  oscillator.type = wave ?? 'sine';
  oscillator.frequency.setValueAtTime(from, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  oscillator.connect(envelope(stage, at, length, volume));
  oscillator.start(at);
  oscillator.stop(at + length);
};

interface Noise {
  delay?: number;
  /** Center of the band that is let through, in hertz. */
  band: number;
  length: number;
  volume: number;
}

const noise = (stage: Stage, { delay = 0, band, length, volume }: Noise) => {
  const { context } = stage;
  const at = stage.start + delay;
  const buffer = context.createBuffer(
    1,
    Math.ceil(length * context.sampleRate),
    context.sampleRate,
  );
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = band;
  source.connect(filter);
  filter.connect(envelope(stage, at, length, volume));
  source.start(at);
};

/** When the thrown dice touch the table, in seconds at pace 1: see throw-hop in motion.css. */
const DICE_LANDINGS = [0.29, 0.61, 0.83];
const SECOND_DIE = 0.045;
const QUICKEST_DICE = 0.3;
/** One card of a riffle after another, in seconds. */
const PURR = 0.02;
const CARDS_HEARD = 28;

/** `pace` is how long movement takes compared with normal. Only effects with a rhythm use it. */
export const EFFECTS: Record<SoundName, (stage: Stage, pace: number) => void> = {
  /** Two dice landing, bouncing twice and settling, each bounce quieter than the last. */
  dice: (stage, pace) => {
    // Never closer together than a quick rattle, even when the dice don't move at all.
    const stretch = Math.max(pace, QUICKEST_DICE);
    DICE_LANDINGS.forEach((at, i) => {
      const volume = 0.6 * 0.6 ** i;
      [0, SECOND_DIE].forEach((later, die) => {
        const delay = (at + later) * stretch;
        noise(stage, { delay, band: 1800 + 500 * die, length: 0.06, volume });
        tone(stage, { delay, from: 420 - 70 * die, to: 220, length: 0.07, volume: volume * 0.6 });
      });
    });
  },
  /** A wooden piece set down firmly. */
  build: (stage) => {
    tone(stage, { from: 240, to: 90, length: 0.16, volume: 0.6 });
    noise(stage, { band: 900, length: 0.06, volume: 0.45 });
    tone(stage, { delay: 0.09, from: 330, to: 160, length: 0.1, volume: 0.2 });
  },
  /** Two coins. */
  trade: (stage) => {
    tone(stage, { from: 1318, length: 0.16, volume: 0.3, wave: 'triangle' });
    tone(stage, { delay: 0.09, from: 1760, length: 0.26, volume: 0.3, wave: 'triangle' });
  },
  /** A low, uneasy slide. */
  robber: (stage) => {
    tone(stage, { from: 196, to: 98, length: 0.5, volume: 0.35, wave: 'triangle' });
    tone(stage, { delay: 0.04, from: 208, to: 92, length: 0.5, volume: 0.25, wave: 'triangle' });
    noise(stage, { band: 300, length: 0.35, volume: 0.25 });
  },
  /** A rising major chord, last note held. */
  victory: (stage) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((from, i) => {
      const length = i === 3 ? 0.9 : 0.28;
      tone(stage, { delay: i * 0.13, from, length, volume: 0.3, wave: 'triangle' });
      tone(stage, { delay: i * 0.13, from: from / 2, length, volume: 0.15 });
    });
  },
  /** Cards falling on each other in a quick purr. */
  shuffle: (stage, pace) => {
    for (let i = 0; i < CARDS_HEARD; i++)
      noise(stage, {
        delay: i * PURR * Math.max(pace, 0.5),
        band: 2400 + (i % 4) * 260,
        length: 0.03,
        volume: 0.25 + 0.2 * (i / CARDS_HEARD),
      });
  },
  /** A bright call that the game begins. */
  start: (stage) => {
    [392, 587.33, 783.99].forEach((from, i) => {
      const length = i === 2 ? 0.8 : 0.16;
      tone(stage, { delay: i * 0.1, from, length, volume: 0.3, wave: 'triangle' });
    });
    noise(stage, { delay: 0.2, band: 6000, length: 0.5, volume: 0.12 });
  },
  /** A card sliding across the table. */
  card: (stage) => {
    noise(stage, { band: 3200, length: 0.09, volume: 0.8 });
    noise(stage, { delay: 0.05, band: 2200, length: 0.05, volume: 0.4 });
  },
};
