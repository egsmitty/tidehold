import { COAST, EDGES, HEXES, VERTICES } from '../../engine/geometry.ts';
import type { Point } from '../../engine/geometry.ts';
import type { EdgeId, HexId, VertexId } from '../../engine/types.ts';

/** Board units per hex side. */
const SCALE = 100;
/** Room for the island, its harbors and a margin of open sea. */
export const VIEW_BOX = '-560 -505 1120 1010';

const scaled = ({ x, y }: Point): Point => ({ x: x * SCALE, y: y * SCALE });

export const hexPoint = (id: HexId): Point => scaled(HEXES[id]!.center);
export const vertexPoint = (id: VertexId): Point => scaled(VERTICES[id]!.position);

/** The middle of an edge, and its slope in degrees (-90 to 90, so that pieces stay upright). */
export const edgePlace = (id: EdgeId): Point & { angle: number } => {
  const [a, b] = EDGES[id]!.vertices.map(vertexPoint) as [Point, Point];
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  const angle = (Math.atan2(right.y - left.y, right.x - left.x) * 180) / Math.PI;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle };
};

export const at = ({ x, y }: Point): string => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;

/** A pointy-top hex outline around the origin; `radius` is its center-to-corner distance. */
export const hexPath = (radius: number): string => {
  const w = (radius * Math.sqrt(3)) / 2;
  const h = radius / 2;
  const f = (n: number) => n.toFixed(1);
  return `M0 ${f(-radius)}L${f(w)} ${f(-h)}V${f(h)}L0 ${f(radius)}L${f(-w)} ${f(h)}V${f(-h)}Z`;
};

/** The whole coastline as one closed path. */
export const COAST_PATH: string = (() => {
  const corners = COAST.map((edge, i) => {
    const next = EDGES[COAST[(i + 1) % COAST.length]!]!.vertices;
    return EDGES[edge]!.vertices.find((v) => next.includes(v))!;
  });
  const points = corners.map(vertexPoint).map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`);
  return `M${points.join('L')}Z`;
})();

export interface HarborPlace {
  boat: Point;
  /** From each corner the harbor serves to the boat. */
  jetties: [Point, Point][];
}

const BOAT_DISTANCE = 80;

export const harborPlace = (edgeId: EdgeId): HarborPlace => {
  const edge = EDGES[edgeId]!;
  const middle = edgePlace(edgeId);
  const inland = hexPoint(edge.hexes[0]!);
  const length = Math.hypot(middle.x - inland.x, middle.y - inland.y);
  const out = { x: (middle.x - inland.x) / length, y: (middle.y - inland.y) / length };
  const jetties = edge.vertices.map(vertexPoint).map((corner): [Point, Point] => {
    const side = { x: corner.x - middle.x, y: corner.y - middle.y };
    return [
      { x: corner.x + out.x * 6, y: corner.y + out.y * 6 },
      {
        x: middle.x + out.x * (BOAT_DISTANCE - 22) + side.x * 0.42,
        y: middle.y + out.y * (BOAT_DISTANCE - 22) + side.y * 0.42,
      },
    ];
  });
  return {
    boat: { x: middle.x + out.x * BOAT_DISTANCE, y: middle.y + out.y * BOAT_DISTANCE },
    jetties,
  };
};
