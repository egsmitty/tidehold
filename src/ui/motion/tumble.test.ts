import { describe, expect, it } from 'vitest';
import { tumble, type Point } from './tumble.ts';

const die = 100;
const reach = { x: 300, y: 180 };
const throwAt = (at: Point, velocity: Point, seed = 0.5) =>
  tumble({
    die,
    reach,
    from: [
      { x: at.x - 45, y: at.y },
      { x: at.x + 45, y: at.y },
    ],
    velocity,
    seconds: 1.6,
    random: () => seed,
  });

describe('dice thrown by hand', () => {
  it('never leave the table and never lie on top of each other, however they are thrown', () => {
    for (let i = 0; i < 400; i++) {
      const angle = i * 0.7;
      const speed = (i % 20) * 400;
      const at = { x: ((i * 97) % 700) - 350, y: ((i * 53) % 440) - 220 };
      const velocity = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
      const { frames } = throwAt(at, velocity, (i % 10) / 10);
      const all = frames.flat();
      expect(Math.max(...all.map(({ x }) => Math.abs(x)))).toBeLessThanOrEqual(reach.x + 0.01);
      expect(Math.max(...all.map(({ y }) => Math.abs(y)))).toBeLessThanOrEqual(reach.y + 0.01);
      const [a, b] = frames.map((path) => path.at(-1)!) as unknown as [Point, Point];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(die * 1.05);
    }
  });

  it('set off the way they were let go, and slow down quickly', () => {
    const { frames } = throwAt({ x: -200, y: 100 }, { x: 900, y: -350 });
    for (const path of frames) {
      expect(path[12]!.x).toBeGreaterThan(path[0]!.x + 50);
      expect(path[12]!.y).toBeLessThan(path[0]!.y - 10);
      const moved = (i: number) =>
        Math.hypot(path[i + 6]!.x - path[i]!.x, path[i + 6]!.y - path[i]!.y);
      expect(moved(54)).toBeLessThan(moved(0) * 0.5);
      expect(moved(110)).toBe(0);
    }
  });

  it('come back from the rim, with a knock', () => {
    const { frames, knocks } = throwAt({ x: 100, y: 0 }, { x: 2200, y: 0 });
    const xs = frames[1].map(({ x }) => x);
    expect(Math.max(...xs)).toBeCloseTo(reach.x, 0);
    expect(xs.at(-1)).toBeLessThan(reach.x - 30);
    expect(knocks.length).toBeGreaterThan(0);
  });

  it('end with their number up', () => {
    for (const path of throwAt({ x: 0, y: 0 }, { x: -700, y: 900 }).frames) {
      const { turnX, turnY, turnZ, lift } = path.at(-1)!;
      for (const rest of [turnX, turnY, turnZ, lift]) expect(rest).toBeCloseTo(0);
    }
  });

  it('roll to the middle when they are only clicked', () => {
    const { frames } = throwAt({ x: -260, y: 150 }, { x: 0, y: 0 });
    for (const path of frames) expect(Math.abs(path.at(-1)!.x)).toBeLessThan(150);
  });
});
