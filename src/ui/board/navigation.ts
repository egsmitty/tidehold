import type { Point } from '../../engine/geometry.ts';

export type Direction = 'up' | 'down' | 'left' | 'right';

export const ARROW_KEYS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

const UNIT: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** Sideways distance counts double, so arrows prefer spots that lie straight ahead. */
const SIDEWAYS_COST = 2;

/**
 * The best spot to move to from `from`. When nothing lies that way the search wraps round to the
 * far side, so repeated presses always reach somewhere.
 */
export const nextSpot = (
  spots: ReadonlyMap<number, Point>,
  from: number,
  direction: Direction,
): number => {
  const start = spots.get(from);
  if (!start) return from;
  const unit = UNIT[direction];
  let best = { id: from, cost: Infinity };
  let farthest = { id: from, cost: 0 };
  for (const [id, { x, y }] of spots) {
    const ahead = (x - start.x) * unit.x + (y - start.y) * unit.y;
    const sideways = Math.abs((x - start.x) * unit.y) + Math.abs((y - start.y) * unit.x);
    const cost = ahead + SIDEWAYS_COST * sideways;
    if (ahead > 1 && cost < best.cost) best = { id, cost };
    if (ahead < -1 && ahead + sideways < farthest.cost) farthest = { id, cost: ahead + sideways };
  }
  return best.id === from ? farthest.id : best.id;
};
