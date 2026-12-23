import { NUMBER_TOKENS, TERRAIN_COUNTS } from './constants.ts';
import { COAST, HEXES } from './geometry.ts';
import { type Rng, seedToState, shuffle } from './rng.ts';
import {
  type Board,
  type GameConfig,
  type Harbor,
  type HexId,
  RESOURCES,
  type Terrain,
} from './types.ts';

/** Where harbors sit: gaps of 2, 3 and 2 free coast edges, three times round the island. */
export const HARBOR_EDGES: readonly number[] = [1, 4, 8, 11, 14, 18, 21, 24, 28].map(
  (step) => COAST[step]!,
);

// --- The classic island ---

/** Row by row from the top left. The desert has no number. */
const CLASSIC_TILES: [Terrain, number | null][] = [
  ...([
    ['mountains', 10],
    ['pasture', 2],
    ['forest', 9],
  ] as [Terrain, number][]),
  ...([
    ['fields', 12],
    ['hills', 6],
    ['pasture', 4],
    ['hills', 10],
  ] as [Terrain, number][]),
  ...([
    ['fields', 9],
    ['forest', 11],
    ['desert', null],
    ['forest', 3],
    ['mountains', 8],
  ] as [Terrain, number | null][]),
  ...([
    ['forest', 8],
    ['mountains', 3],
    ['fields', 4],
    ['pasture', 5],
  ] as [Terrain, number][]),
  ...([
    ['hills', 5],
    ['fields', 6],
    ['pasture', 11],
  ] as [Terrain, number][]),
];

/** Clockwise from the top left, matching HARBOR_EDGES. */
const CLASSIC_HARBORS: Harbor['kind'][] = [
  'any',
  'wheat',
  'rock',
  'any',
  'sheep',
  'any',
  'any',
  'brick',
  'wood',
];

// --- Random islands ---

/** The base game's fixed token order, laid along the spiral and skipping the desert. */
const SPIRAL_NUMBERS = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];

/** Hexes counterclockwise from the top left corner, winding in to the center. */
const spiral = (): HexId[] => {
  const idAt = (q: number, r: number) => HEXES.findIndex((hex) => hex.q === q && hex.r === r);
  const sides = [
    [-1, 1],
    [0, 1],
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
  ] as const;
  const path: HexId[] = [];
  for (const radius of [2, 1]) {
    let [q, r] = [0, -radius];
    for (const [dq, dr] of sides)
      for (let step = 0; step < radius; step++) {
        path.push(idAt(q, r));
        q += dq;
        r += dr;
      }
  }
  return [...path, idAt(0, 0)];
};
const SPIRAL = spiral();

/** About 1 layout in 40 is fair, so running out of tries means a bug, not bad luck. */
const MAX_TRIES = 100_000;

const isHot = (number: number | null) => number === 6 || number === 8;

/** No 6 or 8 beside another 6 or 8, and no equal numbers side by side. */
export const layoutIsFair = (numbers: readonly (number | null)[]): boolean =>
  HEXES.every((hex, id) =>
    hex.neighbors.every((other) => {
      const a = numbers[id]!;
      const b = numbers[other]!;
      return a === null || b === null || (a !== b && !(isHot(a) && isHot(b)));
    }),
  );

const shuffledTerrain = (rng: Rng): Terrain[] =>
  shuffle(
    rng,
    (Object.keys(TERRAIN_COUNTS) as Terrain[]).flatMap((terrain) =>
      Array<Terrain>(TERRAIN_COUNTS[terrain]).fill(terrain),
    ),
  );

const spiralNumbers = (terrains: Terrain[]): (number | null)[] => {
  const numbers = Array<number | null>(terrains.length).fill(null);
  let next = 0;
  for (const hex of SPIRAL) if (terrains[hex] !== 'desert') numbers[hex] = SPIRAL_NUMBERS[next++]!;
  return numbers;
};

const fairNumbers = (rng: Rng, terrains: Terrain[]): (number | null)[] => {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const tokens = shuffle(rng, [...NUMBER_TOKENS]);
    const numbers = terrains.map((terrain) => (terrain === 'desert' ? null : tokens.pop()!));
    if (layoutIsFair(numbers)) return numbers;
  }
  throw new Error('Could not place the numbers fairly');
};

const assemble = (
  tiles: readonly (readonly [Terrain, number | null])[],
  kinds: readonly Harbor['kind'][],
): Board => ({
  hexes: tiles.map(([terrain, number]) => ({ terrain, number })),
  harbors: HARBOR_EDGES.map((edge, i) => ({ edge, kind: kinds[i]! })),
});

/** The board a game with this config and seed is played on. */
export const createBoard = (config: GameConfig, seed: string): Board => {
  if (config.boardType === 'classic') return assemble(CLASSIC_TILES, CLASSIC_HARBORS);
  if (config.boardType === 'custom') return structuredClone(config.customBoard!);

  const rng: Rng = { state: seedToState(seed) };
  const terrains = shuffledTerrain(rng);
  const numbers =
    config.boardType === 'randomTiles' ? spiralNumbers(terrains) : fairNumbers(rng, terrains);
  const kinds = shuffle<Harbor['kind']>(rng, ['any', 'any', 'any', 'any', ...RESOURCES]);
  return assemble(
    terrains.map((terrain, id) => [terrain, numbers[id]!] as const),
    kinds,
  );
};

// --- Custom islands ---

const isTerrain = (value: unknown): value is Terrain =>
  typeof value === 'string' && Object.hasOwn(TERRAIN_COUNTS, value);

/**
 * Why a custom board can't be played, or null if it can. Any mix of terrain and numbers is
 * allowed; only what the rules need is required.
 */
export const boardProblem = (board: Board | undefined): string | null => {
  if (!board || !Array.isArray(board.hexes) || !Array.isArray(board.harbors))
    return 'That is not a board.';
  if (board.hexes.length !== HEXES.length) return `A board has ${HEXES.length} tiles.`;
  for (const hex of board.hexes) {
    if (!isTerrain(hex?.terrain)) return 'Every tile needs a terrain.';
    if (hex.terrain === 'desert') {
      if (hex.number !== null) return 'A desert has no number.';
    } else if (!NUMBER_TOKENS.includes(hex.number as number)) {
      return 'Every tile except the desert needs a number from 2 to 12, but not 7.';
    }
  }
  if (!board.hexes.some((hex) => hex.terrain === 'desert'))
    return 'Leave at least one desert, where the robber starts.';
  if (board.hexes.every((hex) => hex.terrain === 'desert')) return 'Add some land that produces.';
  const edges = board.harbors.map((harbor) => harbor?.edge);
  if (new Set(edges).size !== edges.length || !edges.every((edge) => HARBOR_EDGES.includes(edge)))
    return 'Harbors must use the marked spots, one each.';
  const kinds: unknown[] = ['any', ...RESOURCES];
  return board.harbors.every((harbor) => kinds.includes(harbor.kind))
    ? null
    : 'Every harbor needs a kind of trade.';
};
