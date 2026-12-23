import { EDGES, longestTrail } from '../../engine/index.ts';
import type { EdgeId, PlayerId, PlayerView, VertexId } from '../../engine/types.ts';

/**
 * The roads that make up a player's longest road, in order along it. The engine only gives its
 * length, so this takes away every road the length does not depend on.
 */
export const longestRoadEdges = (
  { roads, buildings }: Pick<PlayerView, 'roads' | 'buildings'>,
  player: PlayerId,
): EdgeId[] => {
  const length = longestTrail(roads, buildings, player);
  const kept = [...roads];
  roads.forEach((owner, edge) => {
    if (owner !== player) return;
    kept[edge] = null;
    if (longestTrail(kept, buildings, player) < length) kept[edge] = player;
  });
  const trail = kept.flatMap((owner, edge) => (owner === player ? [edge] : []));

  // Walk outward from a loose end, or from anywhere on a closed loop.
  const touching = (vertex: VertexId) =>
    trail.filter((edge) => EDGES[edge]!.vertices.includes(vertex));
  const corners = trail.flatMap((edge) => [...EDGES[edge]!.vertices]);
  const first = corners.find((vertex) => touching(vertex).length % 2 === 1) ?? corners[0];
  if (first === undefined) return [];
  const ordered = new Set<EdgeId>();
  const queue = [first];
  const seen = new Set(queue);
  for (let at = queue.shift(); at !== undefined; at = queue.shift())
    for (const edge of touching(at)) {
      ordered.add(edge);
      for (const next of EDGES[edge]!.vertices)
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
    }
  return [...ordered];
};
