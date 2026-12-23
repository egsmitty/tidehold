import { HEXES, pips, RESOURCES, TERRAIN_RESOURCE, VERTICES, EDGES } from '../engine/index.ts';
import type { Board } from '../engine/index.ts';

/** Facts about one board that never change during a game, worked out once and then reused. */
export interface BoardInfo {
  /** Index into RESOURCES, or -1 for the desert. */
  hexResource: Int8Array;
  hexPips: Uint8Array;
  hexNumber: Uint8Array;
  /** -1 none, 0..4 a 2:1 harbor for that resource, 5 a 3:1 harbor. */
  vertexHarbor: Int8Array;
  vertexPips: Uint8Array;
  /** vertexResourcePips[vertex * 5 + resource] */
  vertexResourcePips: Uint8Array;
  /** Above 1 when this board yields less than its share of a resource. */
  scarcity: Float64Array;
  /** How good a corner is for a settlement, roughly in pips. */
  spotValue: Float64Array;
}

export const ANY_HARBOR = 5;
const R = RESOURCES.length;

const build = (board: Board): BoardInfo => {
  const hexResource = new Int8Array(HEXES.length);
  const hexPips = new Uint8Array(HEXES.length);
  const hexNumber = new Uint8Array(HEXES.length);
  const totals = new Float64Array(R);
  board.hexes.forEach((hex, id) => {
    const resource = TERRAIN_RESOURCE[hex.terrain];
    hexResource[id] = resource === null ? -1 : RESOURCES.indexOf(resource);
    hexPips[id] = pips(hex.number);
    hexNumber[id] = hex.number ?? 0;
    if (resource !== null) totals[hexResource[id]!]! += hexPips[id]!;
  });

  const average = totals.reduce((a, b) => a + b, 0) / R;
  const scarcity = totals.map((t) => Math.min(1.5, Math.max(0.75, average / Math.max(1, t))));

  const vertexHarbor = new Int8Array(VERTICES.length).fill(-1);
  for (const harbor of board.harbors) {
    const kind = harbor.kind === 'any' ? ANY_HARBOR : RESOURCES.indexOf(harbor.kind);
    for (const vertex of EDGES[harbor.edge]!.vertices) vertexHarbor[vertex] = kind;
  }

  const vertexPips = new Uint8Array(VERTICES.length);
  const vertexResourcePips = new Uint8Array(VERTICES.length * R);
  const spotValue = new Float64Array(VERTICES.length);
  VERTICES.forEach((vertex, v) => {
    let value = 0;
    for (const hex of vertex.hexes) {
      const resource = hexResource[hex]!;
      if (resource < 0) continue;
      vertexPips[v]! += hexPips[hex]!;
      vertexResourcePips[v * R + resource]! += hexPips[hex]!;
      value += hexPips[hex]! * scarcity[resource]!;
    }
    spotValue[v] = value + (vertexHarbor[v]! >= 0 ? 1 : 0);
  });

  return {
    hexResource,
    hexPips,
    hexNumber,
    vertexHarbor,
    vertexPips,
    vertexResourcePips,
    scarcity,
    spotValue,
  };
};

const cache = new WeakMap<Board, BoardInfo>();
/** Views are often copies, so boards that are equal but not identical share one entry too. */
let latest: { key: string; info: BoardInfo } | null = null;

export const boardInfo = (board: Board): BoardInfo => {
  let info = cache.get(board);
  if (!info) {
    const key = JSON.stringify(board);
    if (latest?.key !== key) latest = { key, info: build(board) };
    info = latest.info;
    cache.set(board, info);
  }
  return info;
};
