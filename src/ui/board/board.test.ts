import { describe, expect, it } from 'vitest';
import { EDGES, HARBOR_EDGES, HEXES, VERTICES } from '../../engine/index.ts';
import type { Board } from '../../engine/index.ts';
import {
  edgeLabel,
  harborSpotLabel,
  hexTargetLabel,
  houseLabel,
  roadLabel,
  tileLabel,
  vertexLabel,
  vertexPips,
} from './labels.ts';
import { vertexPoint } from './layout.ts';
import { nextSpot } from './navigation.ts';
import type { Direction } from './navigation.ts';

const board: Board = {
  hexes: HEXES.map(() => ({ terrain: 'forest', number: 6 })),
  harbors: [{ edge: HARBOR_EDGES[2]!, kind: 'wheat' }],
};
const inland = VERTICES.findIndex(({ hexes }) => hexes.length === 3);
const [a, b, c] = VERTICES[inland]!.hexes as [number, number, number];
board.hexes[b] = { terrain: 'pasture', number: 8 };
board.hexes[c] = { terrain: 'hills', number: 3 };

describe('spoken labels', () => {
  it('names the hexes around a corner', () => {
    expect(vertexLabel(board, inland)).toBe('forest 6, pasture 8, hills 3');
    expect(vertexPips(board, inland)).toBe(5 + 5 + 2);
  });

  it('names harbors and tiles for the board editor', () => {
    expect(harborSpotLabel(board, HARBOR_EDGES[2]!)).toBe('harbor spot 3, wheat 2 to 1');
    expect(harborSpotLabel(board, HARBOR_EDGES[0]!)).toBe('harbor spot 1, empty');
    expect(tileLabel(board, a)).toBe(`tile ${a + 1}, forest 6`);
  });

  it('says whose piece it is and where it stands', () => {
    const place = 'forest 6, pasture 8, hills 3';
    expect(houseLabel(board, { player: 0, kind: 'city' }, inland)).toBe(`Your city, ${place}`);
    expect(houseLabel(board, { player: 1, kind: 'settlement' }, inland)).toBe(
      `Maren's settlement, ${place}`,
    );
    const edge = EDGES.findIndex(({ hexes }) => hexes.includes(a) && hexes.includes(b));
    expect(roadLabel(board, 2, edge)).toBe(`Tobias's road, ${edgeLabel(board, edge)}`);
    const buildings = VERTICES.map((_, id) =>
      id === inland ? { player: 1, kind: 'city' as const } : null,
    );
    expect(hexTargetLabel(board, buildings, a)).toBe("forest 6, Maren's city");
  });

  it('tells the coast edges of one hex apart', () => {
    const coast = EDGES.flatMap(({ hexes }, id) =>
      hexes.length === 1 && hexes[0] === 0 ? [id] : [],
    );
    expect(new Set(coast.map((id) => edgeLabel(board, id))).size).toBe(coast.length);
  });
});

describe('arrow keys', () => {
  it('can reach every corner from any other', () => {
    const spots = new Map(VERTICES.map((_, id) => [id, vertexPoint(id)]));
    const reached = new Set([0]);
    for (const id of reached) {
      for (const way of ['up', 'down', 'left', 'right'] satisfies Direction[]) {
        reached.add(nextSpot(spots, id, way));
      }
    }
    expect(reached.size).toBe(VERTICES.length);
  });
});
