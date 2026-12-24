/*
 * Two dice thrown over a table with a rim: they slide and roll the way they were let go, lose
 * their speed quickly, bounce off the rim and off each other, and stop. Seen from above. This only
 * decides how they move; what they show was rolled by the engine.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Tumble {
  /** Width of a die, in the unit of all lengths here. */
  die: number;
  /** The middle of a die stays between plus and minus this much. */
  reach: Point;
  /** Where each die leaves the hand, from the middle of the table. */
  from: readonly [Point, Point];
  /** Per second. */
  velocity: Point;
  /** How long they roll, in seconds. */
  seconds: number;
  random?: () => number;
}

export interface Frame extends Point {
  /** How far it has turned around each axis, in degrees; 0 at rest, with its number up. */
  turnX: number;
  turnY: number;
  turnZ: number;
  /** Height above the table as a share of its size, for drawing it larger. */
  lift: number;
}

export interface Tumbled {
  /** For each die the same number of frames, evenly spread over the time. */
  frames: [Frame[], Frame[]];
  /** When something was hit, as a share of the time. */
  knocks: number[];
}

const STEPS = 120;
/** They lie still for the last bit, so that the numbers can be seen where they fell. */
const STOPS_AT = 0.9;
/** Speed left of 1 at the start: most of it is gone early on. */
const FRICTION = 1.7;
const RIM_BOUNCE = 0.62;
/** Centers never come closer than this many widths. */
const APART = 1.12;
/** Die widths per second. Slower than this would not be a roll, faster only a blur. */
const SLOWEST = 5;
const FASTEST = 26;
const DEGREES_PER_WIDTH = 90;
const HOPS = 3;

const speedLeft = (share: number) => (share >= STOPS_AT ? 0 : (1 - share / STOPS_AT) ** FRICTION);
const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));

export const tumble = ({
  die,
  reach,
  from,
  velocity,
  seconds,
  random = Math.random,
}: Tumble): Tumbled => {
  const step = seconds / STEPS;
  let speed = Math.hypot(velocity.x, velocity.y);
  let aim = Math.atan2(velocity.y, velocity.x);
  if (speed < SLOWEST * die) {
    // Let go without a push: they roll towards the middle, as far as that is.
    const start = { x: (from[0].x + from[1].x) / 2, y: (from[0].y + from[1].y) / 2 };
    const way = Math.hypot(start.x, start.y);
    if (way > die) aim = Math.atan2(-start.y, -start.x);
    speed = Math.max((way * (FRICTION + 1)) / (STOPS_AT * seconds), SLOWEST * die);
  }
  speed = Math.min(speed, FASTEST * die);
  const dice = from.map((at, i) => {
    const angle = aim + (i === 0 ? -1 : 1) * (0.06 + random() * 0.12);
    const own = speed * (0.88 + random() * 0.24);
    return {
      x: clamp(at.x, reach.x),
      y: clamp(at.y, reach.y),
      vx: Math.cos(angle) * own,
      vy: Math.sin(angle) * own,
    };
  });
  const [a, b] = dice as [(typeof dice)[0], (typeof dice)[0]];
  const paths: [Point[], Point[]] = [[], []];
  const knocks: number[] = [];

  const keepIn = () => {
    let hit = false;
    for (const d of dice) {
      if (Math.abs(d.x) > reach.x) {
        d.x = clamp(d.x, reach.x);
        if (d.vx * d.x > 0) {
          d.vx *= -RIM_BOUNCE;
          hit = true;
        }
      }
      if (Math.abs(d.y) > reach.y) {
        d.y = clamp(d.y, reach.y);
        if (d.vy * d.y > 0) {
          d.vy *= -RIM_BOUNCE;
          hit = true;
        }
      }
    }
    return hit;
  };
  const keepApart = () => {
    let [dx, dy] = [b.x - a.x, b.y - a.y];
    let gap = Math.hypot(dx, dy);
    const needed = APART * die;
    if (gap >= needed) return false;
    if (gap < 0.001) [dx, dy, gap] = [1, 0, 1];
    const [nx, ny] = [dx / gap, dy / gap];
    const push = (needed - Math.hypot(b.x - a.x, b.y - a.y)) / 2;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return false;
    // Equal weights swap what they carry towards each other.
    a.vx -= closing * nx * 0.9;
    a.vy -= closing * ny * 0.9;
    b.vx += closing * nx * 0.9;
    b.vy += closing * ny * 0.9;
    return true;
  };

  // Both dice start inside and side by side, also when the hand was in a corner.
  for (let i = 0; i < 20; i++) {
    keepApart();
    for (const d of dice) {
      d.x = clamp(d.x, reach.x);
      d.y = clamp(d.y, reach.y);
    }
  }
  for (let i = 0; i <= STEPS; i++) {
    dice.forEach(({ x, y }, d) => paths[d]!.push({ x, y }));
    const left = speedLeft(i / STEPS);
    if (left === 0) continue;
    for (const d of dice) {
      d.x += d.vx * left * step;
      d.y += d.vy * left * step;
    }
    const touched = [keepApart(), keepIn()].some(Boolean);
    // Pushed off the rim, they may touch again.
    for (let again = 0; again < 8; again++) {
      keepApart();
      keepIn();
    }
    if (touched && left > 0.08) knocks.push(i / STEPS);
  }

  const frames = paths.map((path, d) => {
    const end = path.at(-1)!;
    return path.map(({ x, y }, i): Frame => {
      const share = i / STEPS;
      const loose = Math.max(0, 1 - share / STOPS_AT);
      return {
        x,
        y,
        turnX: ((end.y - y) / die) * DEGREES_PER_WIDTH,
        turnY: ((x - end.x) / die) * DEGREES_PER_WIDTH,
        turnZ: (d === 0 ? 200 : -250) * loose ** 2,
        lift: Math.abs(Math.sin(Math.PI * HOPS * Math.min(share / STOPS_AT, 1))) * loose ** 2,
      };
    });
  }) as [Frame[], Frame[]];
  return { frames, knocks };
};
