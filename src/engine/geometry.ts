import type { EdgeId, HexId, VertexId } from './types.ts';

/**
 * The fixed shape of the island, computed once.
 *
 * Hexes use axial coordinates (q, r) with pointy tops. A corner lies between two
 * neighboring directions, so 3 * hex + dirA + dirB is a whole-number key that comes out
 * the same whichever of the corner's hexes it is computed from. That key makes ids canonical.
 */

/** Clockwise on screen, starting east. */
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;

const RADIUS = 2;

export interface Point {
  x: number;
  y: number;
}

/** Position of an axial coordinate when a hex's side is 1; y points down. */
const toPoint = (q: number, r: number): Point => ({ x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r });

interface HexInfo {
  q: number;
  r: number;
  center: Point;
  /** Six corners, clockwise from the lower right. */
  vertices: VertexId[];
  /** edges[i] joins vertices[i] and vertices[(i + 1) % 6]. */
  edges: EdgeId[];
  neighbors: HexId[];
}

interface VertexInfo {
  position: Point;
  hexes: HexId[];
  edges: EdgeId[];
  neighbors: VertexId[];
}

interface EdgeInfo {
  vertices: readonly [VertexId, VertexId];
  /** One hex on the coast, two inland. */
  hexes: HexId[];
  /** Edges sharing a corner with this one. */
  neighbors: EdgeId[];
}

const hexes: HexInfo[] = [];
const vertices: VertexInfo[] = [];
const edges: EdgeInfo[] = [];

const hexIds = new Map<string, HexId>();
for (let r = -RADIUS; r <= RADIUS; r++) {
  for (let q = -RADIUS; q <= RADIUS; q++) {
    if (Math.abs(q + r) > RADIUS) continue;
    hexIds.set(`${q},${r}`, hexes.length);
    hexes.push({ q, r, center: toPoint(q, r), vertices: [], edges: [], neighbors: [] });
  }
}

const vertexIds = new Map<string, VertexId>();
const edgeIds = new Map<string, EdgeId>();

hexes.forEach((hex, hexId) => {
  DIRECTIONS.forEach(([dq, dr], i) => {
    const neighbor = hexIds.get(`${hex.q + dq},${hex.r + dr}`);
    if (neighbor !== undefined) hex.neighbors.push(neighbor);

    const [nq, nr] = DIRECTIONS[(i + 1) % 6]!;
    const q3 = 3 * hex.q + dq + nq;
    const r3 = 3 * hex.r + dr + nr;
    const key = `${q3},${r3}`;
    let vertexId = vertexIds.get(key);
    if (vertexId === undefined) {
      vertexId = vertices.length;
      vertexIds.set(key, vertexId);
      vertices.push({ position: toPoint(q3 / 3, r3 / 3), hexes: [], edges: [], neighbors: [] });
    }
    hex.vertices.push(vertexId);
    vertices[vertexId]!.hexes.push(hexId);
  });

  hex.vertices.forEach((a, i) => {
    const b = hex.vertices[(i + 1) % 6]!;
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let edgeId = edgeIds.get(key);
    if (edgeId === undefined) {
      edgeId = edges.length;
      edgeIds.set(key, edgeId);
      edges.push({ vertices: a < b ? [a, b] : [b, a], hexes: [], neighbors: [] });
      vertices[a]!.edges.push(edgeId);
      vertices[b]!.edges.push(edgeId);
      vertices[a]!.neighbors.push(b);
      vertices[b]!.neighbors.push(a);
    }
    hex.edges.push(edgeId);
    edges[edgeId]!.hexes.push(hexId);
  });
});

edges.forEach((edge, id) => {
  edge.neighbors = edge.vertices.flatMap((v) => vertices[v]!.edges.filter((e) => e !== id));
});

/** The coastline in walking order, so that neighbors in the list share a corner. */
const walkCoast = (): EdgeId[] => {
  const isCoast = (id: EdgeId) => edges[id]!.hexes.length === 1;
  const start = edges.findIndex((edge) => edge.hexes.length === 1);
  const path = [start];
  let at = edges[start]!.vertices[1];
  for (;;) {
    const last = path[path.length - 1]!;
    const next = vertices[at]!.edges.find((id) => id !== last && isCoast(id))!;
    if (next === start) return path;
    path.push(next);
    const [a, b] = edges[next]!.vertices;
    at = a === at ? b : a;
  }
};

export const HEXES: readonly Readonly<HexInfo>[] = hexes;
export const VERTICES: readonly Readonly<VertexInfo>[] = vertices;
export const EDGES: readonly Readonly<EdgeInfo>[] = edges;
export const COAST: readonly EdgeId[] = walkCoast();

/** The edge joining two neighboring corners, or undefined. */
export const edgeBetween = (a: VertexId, b: VertexId): EdgeId | undefined =>
  edgeIds.get(a < b ? `${a},${b}` : `${b},${a}`);
