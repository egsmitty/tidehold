/**
 * A riffle shuffle with a bridge, drawn card by card on a canvas. Each card is a bent sheet: a
 * curve along its front edge, repeated a little higher and smaller for the edge behind. Every
 * moment of the shuffle is a pose, and a card moves from one pose to the next in its own time.
 */

const CARDS = 30;
const WIDTH = 270;
const DEPTH = 104;
/** The far edge looks this much shorter. */
const FAR = 0.88;
const THICK = 3.4;
const POINTS = 14;
/** How far the halves lie from the middle, with their inner ends overlapping. */
const APART = 0.62 * WIDTH;
const MEET = 0.41 * WIDTH;
const LIFT = 62;
const ARCH = 118;

interface Point {
  x: number;
  y: number;
}
/** Where the point `s` (0 left, 1 right) along the front edge of card `k` lies. */
type Pose = (k: number, s: number) => Point;

const sideOf = (k: number) => (k % 2 === 0 ? -1 : 1);
const inHalf = (k: number) => Math.floor(k / 2);
const along = (center: number, s: number) => center + (s - 0.5) * WIDTH;

const pack: Pose = (k, s) => ({ x: along(0, s), y: -k * THICK });
const above: Pose = (k, s) => ({ x: along(0, s), y: -k * THICK - 420 });
const halves: Pose = (k, s) => ({ x: along(sideOf(k) * APART, s), y: -inHalf(k) * THICK });
/** The thumbs lift the inner ends. */
const bent: Pose = (k, s) => {
  const inner = sideOf(k) < 0 ? s : 1 - s;
  return { x: along(sideOf(k) * MEET, s), y: -inHalf(k) * THICK - LIFT * inner * inner };
};
const woven: Pose = (k, s) => ({ x: along(sideOf(k) * MEET, s), y: -k * THICK });
const bridge: Pose = (k, s) => {
  const { x } = woven(k, s);
  const span = MEET + WIDTH / 2;
  const u = x / span;
  return { x: x * 0.8, y: -k * THICK - ARCH * (1 - u * u) };
};

interface Step {
  pose: Pose;
  /** In milliseconds: when the first card sets off, how long one takes, and the wait between two. */
  start: number;
  length: number;
  stagger: number;
}

const STEPS: readonly Step[] = [
  { pose: pack, start: 0, length: 300, stagger: 2 },
  { pose: halves, start: 430, length: 280, stagger: 0 },
  { pose: bent, start: 740, length: 230, stagger: 0 },
  { pose: woven, start: 1000, length: 150, stagger: 19 },
  { pose: bridge, start: 1760, length: 330, stagger: 0 },
  { pose: pack, start: 2200, length: 210, stagger: 17 },
];
export const RIFFLE_AT = 1000;
export const CASCADE_AT = 2200;
export const SHUFFLE_MS = 3000;
/** The words Game Start, after the shuffle. */
export const TITLE_MS = 2200;

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** The front edge of card `k`, so many milliseconds into the shuffle. */
export const cardAt = (k: number, time: number): Point[] => {
  let from = above;
  let to = above;
  let progress = 1;
  for (const { pose, start, length, stagger } of STEPS) {
    const begun = time - start - k * stagger;
    if (begun < 0) break;
    from = to;
    to = pose;
    progress = ease(Math.min(1, begun / length));
  }
  return Array.from({ length: POINTS }, (_, i) => {
    const s = i / (POINTS - 1);
    const [a, b] = [from(k, s), to(k, s)];
    return { x: a.x + (b.x - a.x) * progress, y: a.y + (b.y - a.y) * progress };
  });
};

const COLORS = {
  frame: '#a07a53',
  edge: '#1b110b',
  back: '#6b2c63',
  line: '#d79bcb',
  star: '#f3dba4',
};

/** Draws the whole pack around (0, 0), the middle of its lowest front edge. */
export const drawShuffle = (context: CanvasRenderingContext2D, time: number): void => {
  context.lineJoin = 'round';
  for (let k = 0; k < CARDS; k++) {
    const front = cardAt(k, time);
    /** A point on the card: `s` along it and `d` from the front edge to the back. */
    const on = (s: number, d: number): Point => {
      const place = s * (POINTS - 1);
      const i = Math.min(POINTS - 2, Math.floor(place));
      const [a, b] = [front[i]!, front[i + 1]!];
      const x = a.x + (b.x - a.x) * (place - i);
      const y = a.y + (b.y - a.y) * (place - i);
      return { x: x * (1 - d * (1 - FAR)), y: y - d * DEPTH };
    };
    const sheet = (inset: number, deep: number) => {
      context.beginPath();
      for (let i = 0; i < POINTS; i++) {
        const { x, y } = on(inset + (1 - 2 * inset) * (i / (POINTS - 1)), deep);
        context.lineTo(x, y);
      }
      for (let i = POINTS - 1; i >= 0; i--) {
        const { x, y } = on(inset + (1 - 2 * inset) * (i / (POINTS - 1)), 1 - deep);
        context.lineTo(x, y);
      }
      context.closePath();
    };
    sheet(0, 0);
    context.fillStyle = COLORS.frame;
    context.fill();
    context.strokeStyle = COLORS.edge;
    context.lineWidth = 1.5;
    context.stroke();
    sheet(0.045, 0.1);
    context.fillStyle = COLORS.back;
    context.fill();
    sheet(0.09, 0.2);
    context.strokeStyle = COLORS.line;
    context.lineWidth = 1.4;
    context.stroke();
    context.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const size = i % 2 === 0 ? 1 : 0.34;
      const { x, y } = on(0.5 + Math.cos(angle) * 0.13 * size, 0.5 + Math.sin(angle) * 0.3 * size);
      context.lineTo(x, y);
    }
    context.closePath();
    context.fillStyle = COLORS.star;
    context.fill();
  }
};
