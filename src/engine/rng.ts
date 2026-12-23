/** Small seeded generator (mulberry32). Its whole state is one integer, so it saves easily. */
export interface Rng {
  state: number;
}

/** Turns any text into a starting state (FNV-1a). */
export const seedToState = (seed: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
};

/** A number in [0, 1). Advances `rng`. */
export const nextFloat = (rng: Rng): number => {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** A whole number from 0 to `limit - 1`. */
export const nextInt = (rng: Rng, limit: number): number => Math.floor(nextFloat(rng) * limit);

/** Shuffles in place and returns the same array. */
export const shuffle = <T>(rng: Rng, items: T[]): T[] => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(rng, i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
};

/** Whether a value can be used as a generator state: a whole number that fits 32 bits. */
export const isEntropy = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 0xffffffff;
