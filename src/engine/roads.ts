import { EDGES, VERTICES } from './geometry.ts';
import type { Building, EdgeId, PlayerId, VertexId } from './types.ts';

/**
 * Length of a player's longest trail: each road at most once, corners as often as you like.
 * An opponent's building stops a trail from passing through, but a trail may start or end there.
 * With at most 15 roads, trying every trail from every corner is quick enough.
 */
export const longestTrail = (
  roads: readonly (PlayerId | null)[],
  buildings: readonly (Building | null)[],
  player: PlayerId,
): number => {
  const used = new Set<EdgeId>();

  const extend = (at: VertexId): number => {
    let best = 0;
    for (const edge of VERTICES[at]!.edges) {
      if (roads[edge] !== player || used.has(edge)) continue;
      const [a, b] = EDGES[edge]!.vertices;
      const next = a === at ? b : a;
      const building = buildings[next];
      const blocked = building && building.player !== player;
      used.add(edge);
      best = Math.max(best, 1 + (blocked ? 0 : extend(next)));
      used.delete(edge);
    }
    return best;
  };

  const starts = new Set<VertexId>();
  roads.forEach((owner, edge) => {
    if (owner === player) EDGES[edge]!.vertices.forEach((v) => starts.add(v));
  });
  let longest = 0;
  for (const start of starts) longest = Math.max(longest, extend(start));
  return longest;
};
