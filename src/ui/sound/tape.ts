/**
 * Draws sounds sample by sample. Things that are struck ring at a few pitches of their own, each
 * fading at its own speed: which pitches those are is what makes wood sound like wood and a coin
 * like a coin. Air and friction are filtered noise, and voices are a buzz shaped by a mouth.
 */

/** The pitches at which a material rings, as multiples of the lowest. */
export const WOOD = [1, 2.57, 4.2, 5.9, 7.3];
export const METAL = [1, 1.483, 2.06, 2.73, 3.41, 4.2, 5.3];
export const STONE = [1, 1.71, 2.33, 3.94, 5.1];
export const BELL = [0.5, 1, 1.19, 1.5, 2, 2.74, 3.01, 3.76, 4.07];
export const SKIN = [1, 1.59, 2.14, 2.3, 2.65];

type Curve = number | ((part: number) => number);
/** `part` runs from 0 to 1 over the length of a sound. */
const at = (curve: Curve, part: number) => (typeof curve === 'number' ? curve : curve(part));
const TURN = Math.PI * 2;
const OVERTONES = 9;
const SHARE = Array.from({ length: OVERTONES }, (_, i) => (i + 1) ** -0.6);
export const jitter = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

export class Tape {
  readonly samples: Float32Array<ArrayBuffer>;
  private readonly rate: number;

  constructor(rate: number, seconds: number) {
    this.rate = rate;
    this.samples = new Float32Array(Math.ceil(rate * seconds));
  }

  /** Calls `sample` with the seconds since `start`, and adds what it returns. */
  private write(start: number, seconds: number, sample: (time: number) => number): void {
    const first = Math.max(0, Math.round(start * this.rate));
    const last = Math.min(this.samples.length, first + Math.round(seconds * this.rate));
    for (let i = first; i < last; i++) this.samples[i]! += sample((i - first) / this.rate);
  }

  /** Something is hit. `decay` is how many seconds its lowest pitch takes to fade. */
  strike(
    start: number,
    material: readonly number[],
    pitch: number,
    { decay, volume, hard = 0.5 }: { decay: number; volume: number; hard?: number },
  ): void {
    for (const ratio of material) {
      const frequency = pitch * ratio * jitter(0.012);
      if (frequency > this.rate * 0.45) continue;
      const fade = decay / ratio ** 0.75;
      const loud = volume * ratio ** (hard * 1.6 - 1.6) * jitter(0.2);
      // A fading sine, each sample made from the two before it: much cheaper than Math.sin.
      const angle = (TURN * frequency) / this.rate;
      const shrink = Math.exp(-1 / (fade * this.rate));
      const turn = 2 * shrink * Math.cos(angle);
      const phase = Math.random() * 0.6;
      let one = loud * Math.sin(phase - angle);
      let two = (loud * Math.sin(phase - 2 * angle)) / shrink;
      this.write(start, fade * 6, (time) => {
        const next = turn * one - shrink * shrink * two;
        two = one;
        one = next;
        return next * Math.min(1, time * 2500);
      });
    }
  }

  /** Air, friction or impact: noise through one band, whose middle may move. */
  hiss(
    start: number,
    seconds: number,
    {
      band,
      width = 0.8,
      volume,
      attack = 0.02,
    }: { band: Curve; width?: number; volume: number; attack?: number },
  ): void {
    let low = 0;
    let middle = 0;
    this.write(start, seconds, (time) => {
      const part = time / seconds;
      const turn = 2 * Math.sin((Math.PI * Math.min(at(band, part), this.rate / 6.5)) / this.rate);
      low += turn * middle;
      middle += turn * (Math.random() * 2 - 1 - low - width * middle);
      const loud = part < attack ? part / attack : ((1 - part) / (1 - attack)) ** 2;
      return middle * loud * volume;
    });
  }

  /** A drum or a heavy step: a pitch that drops as it fades. */
  thump(start: number, pitch: number, seconds: number, volume: number): void {
    let phase = 0;
    this.write(start, seconds, (time) => {
      phase += (TURN * pitch * (0.45 + 1.1 * Math.exp(-time * 28))) / this.rate;
      return volume * Math.sin(phase) * (1 - time / seconds) ** 2.2;
    });
  }

  /** A horn: the harder it is blown, the brighter it gets. */
  horn(start: number, pitch: number, seconds: number, volume: number): void {
    for (const detune of [0.997, 1.004]) {
      this.write(start, seconds + 0.12, (time) => {
        const swell =
          Math.min(1, time / 0.045) * (time > seconds ? 1 - (time - seconds) / 0.12 : 1);
        const bright = swell * (0.62 + 0.3 * Math.exp(-time * 5));
        const bend = pitch * detune * (time < 0.04 ? 0.985 + time * 0.375 : 1);
        const wobble = time > 0.25 ? 0.05 * Math.sin(TURN * 5.2 * time) : 0;
        // Every overtone follows from the two below it, and each is weaker by the same measure.
        const angle = TURN * bend * time + wobble;
        const twice = 2 * Math.cos(angle);
        const weaker = bright ** 0.75;
        let [below, sine, strength, sum] = [0, Math.sin(angle), weaker, 0];
        for (let n = 1; n <= OVERTONES; n++) {
          sum += strength * SHARE[n - 1]! * sine;
          [below, sine] = [sine, twice * sine - below];
          strength *= weaker;
        }
        return sum * swell * volume * 0.3;
      });
    }
  }

  /** A throat and a mouth. The formants are the pitches the mouth lets through. */
  voice(
    start: number,
    seconds: number,
    {
      pitch,
      loud,
      formants,
      volume,
      breath = 0.12,
    }: { pitch: Curve; loud: Curve; formants: readonly number[]; volume: number; breath?: number },
  ): void {
    const mouth = formants.map((frequency, i) => {
      const reach = Math.exp((-Math.PI * (70 + i * 40)) / this.rate);
      return {
        turn: 2 * reach * Math.cos((TURN * frequency) / this.rate),
        reach: reach * reach,
        one: 0,
        two: 0,
        gain: (1 - reach) * 2 ** -i * 2,
      };
    });
    let phase = 0;
    this.write(start, seconds, (time) => {
      const part = time / seconds;
      phase = (phase + at(pitch, part) / this.rate) % 1;
      const buzz = 1 - 2 * phase + (Math.random() * 2 - 1) * breath * 4;
      let sum = 0;
      for (const band of mouth) {
        const next = band.gain * buzz + band.turn * band.one - band.reach * band.two;
        band.two = band.one;
        band.one = next;
        sum += next;
      }
      return sum * at(loud, part) * volume;
    });
  }

  /** Makes the loudest moment as loud as `level`, and lets the end fade out without a click. */
  level(level: number): void {
    let peak = 0;
    for (const sample of this.samples) peak = Math.max(peak, Math.abs(sample));
    if (peak === 0) return;
    const { length } = this.samples;
    const fade = this.rate * 0.04;
    for (let i = 0; i < length; i++)
      this.samples[i]! *= (level / peak) * Math.min(1, (length - 1 - i) / fade);
  }
}

/** The echo of a small wooden room: many reflections that lose their brightness as they fade. */
export const roomEcho = (rate: number): Float32Array<ArrayBuffer> => {
  const samples = new Float32Array(Math.ceil(rate * 0.9));
  let dull = 0;
  for (let i = 0; i < samples.length; i++) {
    const part = i / samples.length;
    dull += (Math.random() * 2 - 1 - dull) * (0.75 - 0.6 * part);
    samples[i] = i < rate * 0.008 ? 0 : dull * Math.exp(-part * 6.5);
  }
  return samples;
};
