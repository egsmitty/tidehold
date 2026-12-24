import { boardInfo } from '../../bots/index.ts';
import {
  COSTS,
  EDGES,
  HEXES,
  TERRAIN_RESOURCE,
  VERTICES,
  cornerIsOpen,
  countCards,
  emptyCounts,
  pips,
  touchesOwnRoad,
} from '../../engine/index.ts';
import {
  RESOURCES,
  type Board,
  type EdgeId,
  type HexId,
  type PlayerId,
  type PlayerView,
  type Resource,
  type ResourceCounts,
  type VertexId,
} from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { missingCards, type Buildable } from '../game/availability.ts';
import { HUMAN } from '../game/controller.ts';
import { joinWords } from '../text/describe.ts';

/** What the coach and the tutorial can say about a position. All of it is open to the player. */

export const names = (resources: readonly Resource[]): string =>
  joinWords(resources.map((r) => RESOURCE_NAMES[r]));

export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/** How many of the 36 results of two dice roll one of these numbers. */
const rollsOf = (numbers: Iterable<number>): number =>
  [...new Set(numbers)].reduce((sum, number) => sum + pips(number), 0);

export const resourceOf = (board: Board, hex: HexId): Resource | null =>
  TERRAIN_RESOURCE[board.hexes[hex]!.terrain];

export interface Corner {
  dots: number;
  /** Out of 36: how often at least one of its tiles pays. */
  rolls: number;
  /** The different resources it earns, best first. */
  resources: Resource[];
  dotsOf: ResourceCounts;
  harbor: Resource | 'any' | null;
}

export const cornerFacts = (board: Board, vertex: VertexId): Corner => {
  const dotsOf = emptyCounts();
  const numbers: number[] = [];
  for (const hex of VERTICES[vertex]!.hexes) {
    const resource = resourceOf(board, hex);
    const { number } = board.hexes[hex]!;
    if (!resource || number === null) continue;
    dotsOf[resource] += pips(number);
    numbers.push(number);
  }
  const harbor = board.harbors.find(({ edge }) => EDGES[edge]!.vertices.includes(vertex));
  return {
    dots: countCards(dotsOf),
    rolls: rollsOf(numbers),
    resources: RESOURCES.filter((r) => dotsOf[r] > 0).sort((a, b) => dotsOf[b] - dotsOf[a]),
    dotsOf,
    harbor: harbor?.kind ?? null,
  };
};

/** Dots per resource, a city counting twice. The robber is left out of it: it moves on. */
export const incomeOf = (view: PlayerView, player: PlayerId, except?: HexId): ResourceCounts => {
  const income = emptyCounts();
  view.buildings.forEach((building, vertex) => {
    if (building?.player !== player) return;
    for (const hex of VERTICES[vertex]!.hexes) {
      const resource = resourceOf(view.board, hex);
      if (!resource || hex === except) continue;
      income[resource] += pips(view.board.hexes[hex]!.number) * (building.kind === 'city' ? 2 : 1);
    }
  });
  return income;
};

const myTiles = (view: PlayerView): HexId[] =>
  HEXES.flatMap(({ vertices }, hex) =>
    vertices.some((v) => view.buildings[v]?.player === HUMAN) ? [hex] : [],
  );

/** Out of 36: how often a roll pays you, or pays you this resource. */
export const payingRolls = (view: PlayerView, wanted?: Resource): number =>
  rollsOf(
    myTiles(view).flatMap((hex) => {
      const { number } = view.board.hexes[hex]!;
      const resource = resourceOf(view.board, hex);
      const counts = resource && number !== null && hex !== view.robber;
      return counts && (wanted === undefined || resource === wanted) ? [number] : [];
    }),
  );

export const openCorners = (view: PlayerView): VertexId[] =>
  VERTICES.flatMap((_, v) => (cornerIsOpen(view, v) ? [v] : []));

/** Resources this island yields clearly less of than the others. */
export const scarceOn = (board: Board): Resource[] => {
  const { scarcity } = boardInfo(board);
  return RESOURCES.filter((_, i) => scarcity[i]! >= 1.2);
};

/** Opponents with a road that ends at this corner. */
export const rivalsAt = (view: PlayerView, vertex: VertexId): PlayerId[] =>
  view.players.flatMap((_, id) => (id !== HUMAN && touchesOwnRoad(view, id, vertex) ? [id] : []));

/** The best free corner this road leads to, at once or with one road more. */
export const roadLeadsTo = (
  view: PlayerView,
  edge: EdgeId,
): { vertex: VertexId; reached: boolean } | null => {
  const isMine = (v: VertexId) =>
    view.buildings[v]?.player === HUMAN || touchesOwnRoad(view, HUMAN, v);
  const ends = EDGES[edge]!.vertices.filter((v) => !isMine(v) && view.buildings[v] === null);
  const best = (spots: VertexId[]) =>
    spots
      .filter((v) => cornerIsOpen(view, v))
      .sort((a, b) => cornerFacts(view.board, b).dots - cornerFacts(view.board, a).dots)[0];
  const here = best(ends);
  if (here !== undefined) return { vertex: here, reached: true };
  const next = best(
    ends.flatMap((end) =>
      VERTICES[end]!.edges.flatMap((e) =>
        e === edge || view.roads[e] !== null
          ? []
          : EDGES[e]!.vertices.filter((v) => v !== end && !isMine(v)),
      ),
    ),
  );
  return next === undefined ? null : { vertex: next, reached: false };
};

/** The most visible points among the opponents, and who has them. */
export const strongestRival = (view: PlayerView): { player: PlayerId; points: number } =>
  view.players
    .map(({ visiblePoints }, player) => ({ player, points: visiblePoints }))
    .filter(({ player }) => player !== HUMAN)
    .reduce((best, one) => (one.points > best.points ? one : best));

export interface Goal {
  kind: Buildable;
  missing: ResourceCounts;
}

/** What you are closest to paying for, among the things you have a place for. */
export const nextGoal = (view: PlayerView, hand = view.own.hand): Goal | null => {
  const { stock } = view.players[HUMAN]!;
  const possible: [Buildable, boolean][] = [
    [
      'city',
      stock.cities > 0 &&
        view.buildings.some((b) => b?.player === HUMAN && b.kind === 'settlement'),
    ],
    [
      'settlement',
      stock.settlements > 0 && openCorners(view).some((v) => touchesOwnRoad(view, HUMAN, v)),
    ],
    ['devCard', view.deckSize > 0],
  ];
  const goals = possible
    .filter(([, open]) => open)
    .map(([kind]) => ({ kind, missing: missingCards(hand, COSTS[kind]) }));
  // Points come first: a card is the goal only when it is clearly closer.
  const distance = ({ kind, missing }: Goal) => countCards(missing) + (kind === 'devCard' ? 1 : 0);
  return goals.sort((a, b) => distance(a) - distance(b))[0] ?? null;
};
