import {
  boardProblem,
  HARBOR_EDGES,
  HEXES,
  nextFloat,
  nextInt,
  NUMBER_TOKENS,
  RESOURCES,
  shuffle,
  TERRAIN_RESOURCE,
} from '../src/engine/index.ts';
import type { Board, Harbor, Rng, Terrain } from '../src/engine/index.ts';

const LAND = (Object.keys(TERRAIN_RESOURCE) as Terrain[]).filter((terrain) => terrain !== 'desert');
const HARBOR_KINDS: Harbor['kind'][] = ['any', ...RESOURCES];
const MOST_DESERTS = 6;

/**
 * An island someone might draw in the editor: one to six deserts, any mix of land and numbers, and
 * any number of harbors. Some are lopsided on purpose, for example with no brick at all.
 */
export const randomCustomBoard = (rng: Rng): Board => {
  const pick = <T>(items: readonly T[]): T => items[nextInt(rng, items.length)]!;
  const deserts = 1 + nextInt(rng, MOST_DESERTS);
  const hexes = HEXES.map((_, i): Board['hexes'][number] =>
    i < deserts
      ? { terrain: 'desert', number: null }
      : { terrain: pick(LAND), number: pick(NUMBER_TOKENS) },
  );
  const harborShare = nextFloat(rng);
  const board: Board = {
    hexes: shuffle(rng, hexes),
    harbors: HARBOR_EDGES.filter(() => nextFloat(rng) < harborShare).map((edge) => ({
      edge,
      kind: pick(HARBOR_KINDS),
    })),
  };
  const problem = boardProblem(board);
  if (problem) throw new Error(`The generated custom board is not valid: ${problem}`);
  return board;
};
