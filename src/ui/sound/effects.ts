import type { Resource } from '../../engine/types.ts';
import { BELL, METAL, SKIN, STONE, WOOD, jitter, type Tape } from './tape.ts';

export type SoundName =
  | 'dice'
  | 'rattle'
  | 'build'
  | 'trade'
  | 'robber'
  | 'victory'
  | 'firework'
  | 'card'
  | 'shuffle'
  | 'start'
  | 'heist'
  | 'slash'
  | 'thud'
  | 'alarm'
  | 'turn'
  | 'pop'
  | 'giggle'
  | 'chuckle'
  | 'gasp'
  | Resource;

export interface Effect {
  /** In seconds. */
  length: (pace: number) => number;
  /** The loudest moment, from 0 to 1. */
  level: number;
  /** Goes along with a movement, so it takes longer when that does. The others ignore `pace`. */
  paced?: true;
  /** `pace` is how long movement takes compared with normal. */
  draw: (tape: Tape, pace: number) => void;
}

/** When the thrown dice touch the table, in seconds at pace 1: see throw-hop in motion.css. */
const DICE_LANDINGS = [0.29, 0.61, 0.83];
/** Never closer together than a quick rattle, even when the dice don't move at all. */
const QUICKEST_DICE = 0.3;
/** One card of a riffle after another, in seconds. */
const PURR = 0.019;
const CARDS_HEARD = 30;

const flick = (tape: Tape, at: number, volume = 1) => {
  tape.hiss(at, 0.07, { band: (t) => 5200 - 2600 * t, volume: volume * 0.8, attack: 0.3 });
  tape.hiss(at + 0.05, 0.022, { band: 1700, volume, attack: 0.05 });
};
const knock = (tape: Tape, at: number, pitch: number, volume = 1) => {
  tape.strike(at, WOOD, pitch, { decay: 0.055, volume });
  tape.thump(at, pitch * 0.5, 0.11, volume * 0.7);
  tape.hiss(at, 0.018, { band: 2600, volume: volume * 0.7 });
};
const chip = (tape: Tape, at: number, pitch: number, volume = 1) => {
  tape.strike(at, STONE, pitch, { decay: 0.03, volume, hard: 0.8 });
  tape.hiss(at, 0.05, { band: 3300, volume: volume * 0.35 });
};
const coin = (tape: Tape, at: number, volume = 1) => {
  const pitch = 2900 * jitter(0.18);
  tape.strike(at, METAL, pitch, { decay: 0.16, volume, hard: 0.85 });
  tape.hiss(at, 0.008, { band: 6000, volume: volume * 0.8 });
};
const bell = (tape: Tape, at: number, pitch: number, volume = 1, decay = 0.9) => {
  tape.strike(at, BELL, pitch, { decay, volume, hard: 0.55 });
  tape.hiss(at, 0.012, { band: 4000, volume: volume * 0.5 });
};
/** A low, pleased "heh heh heh". */
const chuckle = (tape: Tape, at: number, volume = 1) => {
  [0, 0.15, 0.29, 0.44].forEach((later, i) => {
    tape.hiss(at + later, 0.05, { band: 1500, volume: volume * 0.12, attack: 0.5 });
    tape.voice(at + later + 0.03, 0.1, {
      pitch: (t) => 128 - i * 8 - t * 22,
      loud: (t) => Math.sin(Math.PI * t) ** 0.7,
      formants: [600, 1350, 2400],
      volume: volume * (1 - i * 0.13),
    });
  });
};

export const EFFECTS: Record<SoundName, Effect> = {
  /** Two dice on a wooden table: they land, bounce and rattle to rest. */
  dice: {
    paced: true,
    length: (pace) => 1.05 * Math.max(pace, QUICKEST_DICE) + 0.25,
    level: 0.8,
    draw: (tape, pace) => {
      const stretch = Math.max(pace, QUICKEST_DICE);
      const land = (at: number, volume: number) => {
        tape.strike(at, WOOD, 1250 * jitter(0.15), { decay: 0.016, volume, hard: 0.8 });
        tape.strike(at, WOOD, 210 * jitter(0.08), { decay: 0.05, volume: volume * 0.55 });
        tape.hiss(at, 0.012, { band: 4200, volume: volume * 0.6 });
      };
      DICE_LANDINGS.forEach((at, i) => {
        const volume = 0.62 ** i;
        [0, 0.045].forEach((later) => {
          land((at + later) * stretch, volume);
          // A die lands on an edge and falls over onto its side.
          land((at + later) * stretch + 0.03 * jitter(0.3), volume * 0.5);
        });
      });
      for (let i = 0; i < 5; i++) land((0.88 + i * 0.03) * stretch, 0.16 - i * 0.025);
    },
  },
  /** Two dice knock together in a closed hand. */
  rattle: {
    length: () => 0.12,
    level: 0.35,
    draw: (tape) => {
      [0, 0.04 * jitter(0.4)].forEach((at, i) => {
        tape.strike(at, WOOD, 1500 * jitter(0.25), {
          decay: 0.012,
          volume: 1 - i * 0.4,
          hard: 0.7,
        });
        tape.hiss(at, 0.01, { band: 3600, volume: 0.35 });
      });
    },
  },
  /** Two blows of a mallet, and the piece settles. */
  build: {
    length: () => 0.6,
    level: 0.75,
    draw: (tape) => {
      knock(tape, 0, 235);
      knock(tape, 0.15, 275, 0.8);
      knock(tape, 0.27, 410, 0.2);
    },
  },
  /** A small handful of coins changes hands. */
  trade: {
    length: () => 1.1,
    level: 0.4,
    draw: (tape) => {
      [0, 0.06, 0.1, 0.19, 0.24, 0.36].forEach((at, i) =>
        coin(tape, at * jitter(0.15), 1 - i * 0.11),
      );
    },
  },
  /** Heavy steps on boards, wind, and a plank that creaks. */
  robber: {
    length: () => 1.4,
    level: 0.6,
    draw: (tape) => {
      tape.hiss(0, 1.35, {
        band: (t) => 320 + 260 * Math.sin(t * 5),
        width: 0.25,
        volume: 0.35,
        attack: 0.4,
      });
      [0, 0.34].forEach((at, i) => {
        tape.thump(at, 82 - i * 8, 0.24, 1.3);
        tape.strike(at, WOOD, 130, { decay: 0.06, volume: 0.5 });
      });
      tape.voice(0.55, 0.55, {
        pitch: (t) => 46 + 38 * t * t + 9 * Math.sin(t * 19),
        loud: (t) => Math.sin(Math.PI * t) * 0.55,
        formants: [820, 1900, 3100],
        volume: 0.7,
        breath: 0.3,
      });
    },
  },
  /** Horns, drums and a cheering harbor. */
  victory: {
    length: () => 9,
    level: 0.75,
    draw: (tape) => {
      const notes: [number, number, number][] = [
        [0, 392, 0.12],
        [0.15, 392, 0.12],
        [0.3, 392, 0.12],
        [0.45, 523.25, 0.42],
        [0.92, 659.25, 0.2],
        [1.16, 783.99, 1.3],
        // The answer, a step higher, and then once more to the top.
        [2.8, 440, 0.12],
        [2.95, 440, 0.12],
        [3.1, 440, 0.12],
        [3.25, 587.33, 0.42],
        [3.72, 698.46, 0.2],
        [3.96, 880, 1.1],
        [5.3, 783.99, 0.16],
        [5.5, 880, 0.16],
        [5.7, 987.77, 0.16],
        [5.9, 1046.5, 2.6],
      ];
      for (const [at, pitch, length] of notes) {
        tape.horn(at, pitch, length, 0.6);
        tape.horn(at, pitch / 2, length, 0.45);
        tape.thump(at, 95, 0.3, 0.9);
      }
      [523.25, 659.25].forEach((pitch) => tape.horn(1.16, pitch, 1.3, 0.4));
      [587.33, 698.46].forEach((pitch) => tape.horn(3.96, pitch, 1.1, 0.4));
      [523.25, 659.25, 783.99].forEach((pitch) => tape.horn(5.9, pitch, 2.6, 0.4));
      // A roll on the drums into the last chord.
      for (let i = 0; i < 12; i++) tape.thump(5.25 + i * 0.054, 80, 0.16, 0.35 + i * 0.04);
      bell(tape, 5.9, 1046.5, 0.6, 1.8);
      bell(tape, 6.2, 1318.5, 0.4, 1.6);
      bell(tape, 6.5, 1567.98, 0.4, 1.6);
      bell(tape, 1.16, 1046.5, 0.5, 1.1);
      for (let i = 0; i < 4; i++)
        tape.hiss(1 + i * 0.14, 2.2 - i * 0.1, {
          band: 800 + i * 420,
          width: 0.7,
          volume: 0.22,
          attack: 0.25,
        });
      for (let i = 0; i < 9; i++)
        tape.voice(1.15 + Math.random() * 0.8, 0.8, {
          pitch: (t) => (200 + i * 34) * (1 + 0.35 * Math.sin(Math.PI * t)),
          loud: (t) => Math.sin(Math.PI * t),
          formants: [720, 1250, 2700],
          volume: 0.13,
        });
    },
  },
  /** A dull boom far up, and the crackle of the sparks. */
  firework: {
    length: () => 1.5,
    level: 0.4,
    draw: (tape) => {
      tape.thump(0, 70, 0.5, 1);
      tape.hiss(0, 0.25, { band: 500, width: 1, volume: 0.5 });
      for (let i = 0; i < 16; i++)
        tape.hiss(0.2 + i * 0.06 + Math.random() * 0.05, 0.03, {
          band: 3000 + Math.random() * 2500,
          volume: 0.35 * (1 - i / 18),
        });
    },
  },
  /** A stiff card drawn over the table and laid down. */
  card: { length: () => 0.2, level: 0.5, draw: (tape) => flick(tape, 0) },
  /** A riffle: the cards drop off the thumbs faster and faster. */
  shuffle: {
    paced: true,
    length: (pace) => CARDS_HEARD * PURR * Math.max(pace, 0.5) + 0.2,
    level: 0.5,
    draw: (tape, pace) => {
      for (let i = 0; i < CARDS_HEARD; i++) {
        const at = i * PURR * Math.max(pace, 0.5) * jitter(0.02);
        const volume = 0.45 + (0.5 * i) / CARDS_HEARD;
        tape.hiss(at, 0.02, { band: 2300 + 900 * Math.random() + i * 30, volume, attack: 0.04 });
        tape.strike(at, SKIN, 430 + i * 5, { decay: 0.006, volume: volume * 0.4 });
      }
    },
  },
  /** A horn call over a drum. */
  start: {
    length: () => 1.8,
    level: 0.7,
    draw: (tape) => {
      tape.thump(0, 90, 0.4, 1.1);
      tape.horn(0, 392, 0.13, 0.6);
      tape.horn(0.17, 523.25, 0.13, 0.6);
      tape.thump(0.34, 80, 0.6, 1.3);
      [523.25, 659.25, 783.99].forEach((pitch) => tape.horn(0.34, pitch, 0.85, 0.45));
      tape.horn(0.34, 261.63, 0.85, 0.5);
      tape.hiss(0.34, 1.3, { band: 6500, volume: 0.25 });
    },
  },
  /** In step with the picture: drums, a hand that swoops in, the snatch, and a chuckle. */
  heist: {
    paced: true,
    length: (pace) => 1.5 * pace + 0.5,
    level: 0.8,
    draw: (tape, pace) => {
      const part = 1.5 * pace;
      tape.thump(0.12 * part, 70, 0.5, 1.5);
      tape.strike(0.12 * part, SKIN, 95, { decay: 0.2, volume: 0.7 });
      [0.24, 0.29, 0.34, 0.39].forEach((at, i) =>
        tape.thump(at * part, 100 + i * 12, 0.12, 0.4 + i * 0.12),
      );
      tape.hiss(0.28 * part, 0.18 * part, {
        band: (t) => 400 + 2200 * t,
        volume: 0.7,
        attack: 0.8,
      });
      flick(tape, 0.45 * part, 1.5);
      tape.hiss(0.5 * part, 0.16 * part, {
        band: (t) => 3600 - 2800 * t,
        volume: 1.2,
        attack: 0.25,
      });
      tape.thump(0.61 * part, 62, 0.5, 1.6);
      chuckle(tape, 0.68 * part, 1.5);
    },
  },
  /** Three hoofbeats, and a blade that is drawn and rings. */
  slash: {
    length: () => 1.7,
    level: 0.65,
    draw: (tape) => {
      [0, 0.09, 0.2, 0.36, 0.45, 0.56].forEach((at, i) => {
        tape.strike(at, WOOD, 390 + (i % 3) * 50, { decay: 0.028, volume: 0.7 });
        tape.thump(at, 105, 0.09, 0.6);
      });
      tape.hiss(0.2, 0.24, { band: (t) => 2500 + 4500 * t, width: 0.35, volume: 0.8, attack: 0.7 });
      tape.strike(0.42, METAL, 1720, { decay: 0.55, volume: 0.45, hard: 0.7 });
    },
  },
  /** Masonry comes down on the table, and gravel follows. */
  thud: {
    length: () => 0.9,
    level: 0.85,
    draw: (tape) => {
      tape.thump(0, 66, 0.55, 1.8);
      tape.strike(0, STONE, 170, { decay: 0.07, volume: 0.9 });
      tape.hiss(0, 0.3, { band: 420, volume: 0.9 });
      for (let i = 0; i < 9; i++)
        chip(tape, 0.09 + Math.random() * 0.45, 900 + Math.random() * 900, 0.16);
    },
  },
  /** The harbor bell, struck twice and twice again. */
  alarm: {
    length: () => 2.4,
    level: 0.55,
    draw: (tape) => {
      [0, 0.17, 0.62, 0.79].forEach((at) => bell(tape, at, 880, 1, 0.6));
    },
  },
  /** One soft stroke of the same bell: it is your turn. */
  turn: { length: () => 1.8, level: 0.3, draw: (tape) => bell(tape, 0, 660, 1, 0.55) },
  /** A cork. */
  pop: {
    length: () => 0.15,
    level: 0.45,
    draw: (tape) => {
      tape.voice(0, 0.05, {
        pitch: (t) => 300 + 700 * t,
        loud: (t) => 1 - t,
        formants: [900, 1500],
        volume: 1,
      });
      tape.hiss(0, 0.02, { band: 1300, volume: 0.6 });
    },
  },

  /** "Hahaha", from a sheep. */
  giggle: {
    length: () => 0.95,
    level: 0.4,
    draw: (tape) => {
      [0, 0.13, 0.26, 0.39, 0.53, 0.68].forEach((at, i) =>
        tape.voice(at * jitter(0.04), 0.11, {
          pitch: (t) => 390 - i * 16 - 70 * t,
          loud: (t) => Math.sin(Math.PI * t) ** 0.6,
          formants: [820, 1500, 2700],
          volume: 1 - i * 0.1,
        }),
      );
    },
  },
  /** The robber's laugh. */
  chuckle: { length: () => 0.8, level: 0.5, draw: (tape) => chuckle(tape, 0) },
  /** "Oooh!" */
  gasp: {
    length: () => 0.7,
    level: 0.35,
    draw: (tape) => {
      tape.voice(0, 0.6, {
        pitch: (t) => 240 + 190 * Math.sin(Math.PI * t * 0.8),
        loud: (t) => Math.min(1, t * 7) * (1 - t) ** 0.7,
        formants: [420, 880, 2300],
        volume: 1,
      });
    },
  },

  // What your tiles yield.
  /** An axe, and the split. */
  wood: {
    length: () => 0.45,
    level: 0.45,
    draw: (tape) => {
      knock(tape, 0, 330);
      tape.hiss(0.015, 0.1, { band: (t) => 2400 - 1300 * t, volume: 0.7 });
      knock(tape, 0.13, 560, 0.3);
    },
  },
  /** Two bricks. */
  brick: {
    length: () => 0.35,
    level: 0.4,
    draw: (tape) => {
      chip(tape, 0, 760);
      chip(tape, 0.09, 890, 0.7);
      tape.hiss(0.09, 0.14, { band: 1900, volume: 0.25 });
    },
  },
  /** Baa. */
  sheep: {
    length: () => 0.75,
    level: 0.35,
    draw: (tape) => {
      const own = jitter(0.12);
      tape.voice(0, 0.62, {
        pitch: (t) => own * (330 - 60 * t) * (1 + 0.035 * Math.sin(t * 34)),
        loud: (t) => Math.min(1, t * 9) * (1 - t) ** 0.6 * (0.62 + 0.38 * Math.sin(t * 34)),
        formants: [680, 1750, 2700],
        volume: 1,
        breath: 0.1,
      });
    },
  },
  /** A sheaf shaken twice. */
  wheat: {
    length: () => 0.5,
    level: 0.3,
    draw: (tape) => {
      tape.hiss(0, 0.2, { band: (t) => 4200 + 1800 * t, volume: 0.9, attack: 0.4 });
      tape.hiss(0.17, 0.27, { band: (t) => 6200 - 2000 * t, volume: 0.8, attack: 0.3 });
      for (let i = 0; i < 12; i++)
        tape.hiss(Math.random() * 0.35, 0.007, { band: 3500, volume: 0.6 });
    },
  },
  /** A pick on rock, and crumbs. */
  rock: {
    length: () => 0.6,
    level: 0.45,
    draw: (tape) => {
      tape.strike(0, METAL, 1450, { decay: 0.07, volume: 0.35 });
      tape.strike(0, STONE, 420, { decay: 0.045, volume: 1 });
      tape.thump(0, 120, 0.12, 0.7);
      [0.11, 0.17, 0.26].forEach((at) => chip(tape, at, 1300 * jitter(0.3), 0.25));
    },
  },
};
