import { describe, expect, it } from 'vitest';
import { COAST, EDGES, HEXES, VERTICES, edgeBetween } from './geometry.ts';

describe('island geometry', () => {
  it('has the counts the rules require', () => {
    expect(HEXES).toHaveLength(19);
    expect(VERTICES).toHaveLength(54);
    expect(EDGES).toHaveLength(72);
    expect(COAST).toHaveLength(30);
    expect(new Set(COAST).size).toBe(30);
  });

  it('has rows of 3, 4, 5, 4, 3', () => {
    const rows = [-2, -1, 0, 1, 2].map((r) => HEXES.filter((hex) => hex.r === r).length);
    expect(rows).toEqual([3, 4, 5, 4, 3]);
  });

  it('gives every edge unit length and ends that match its key', () => {
    EDGES.forEach((edge, id) => {
      const [a, b] = edge.vertices.map((v) => VERTICES[v]!.position);
      expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeCloseTo(1);
      expect(edgeBetween(edge.vertices[1], edge.vertices[0])).toBe(id);
    });
  });

  it('walks the coast so that each edge touches the next', () => {
    COAST.forEach((id, i) => {
      expect(EDGES[id]!.neighbors).toContain(COAST[(i + 1) % COAST.length]);
      expect(EDGES[id]!.hexes).toHaveLength(1);
    });
  });

  it('gives corners two or three neighbors', () => {
    for (const vertex of VERTICES) {
      expect([2, 3]).toContain(vertex.neighbors.length);
      expect(vertex.edges).toHaveLength(vertex.neighbors.length);
    }
  });
});
