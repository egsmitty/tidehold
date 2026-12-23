import { EDGES, HEXES, VERTICES } from '../../engine/geometry.ts';
import { HARBOR_EDGES, pips } from '../../engine/index.ts';
import type {
  Board,
  Building,
  EdgeId,
  Harbor,
  HexId,
  PlayerId,
  VertexId,
} from '../../engine/types.ts';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';
import { hexPoint, edgePlace } from './layout.ts';

/** Words for every spot on the board, spoken by screen readers. */

export const hexLabel = (board: Board, id: HexId): string => {
  const { terrain, number } = board.hexes[id]!;
  if (number !== null) return `${terrain} ${number}`;
  return terrain === 'desert' ? terrain : `${terrain} without a number`;
};

const harborRate = ({ kind }: Harbor): string => (kind === 'any' ? 'any 3 to 1' : `${kind} 2 to 1`);

export const harborLabel = (harbor: Harbor): string => `harbor, ${harborRate(harbor)}`;

/** For the board editor: "tile 5, forest 6". */
export const tileLabel = (board: Board, id: HexId): string =>
  `tile ${id + 1}, ${hexLabel(board, id)}`;

/** For the board editor: "harbor spot 3, wheat 2 to 1". Spots count clockwise. */
export const harborSpotLabel = (board: Board, id: EdgeId): string => {
  const harbor = board.harbors.find(({ edge }) => edge === id);
  return `harbor spot ${HARBOR_EDGES.indexOf(id) + 1}, ${harbor ? harborRate(harbor) : 'empty'}`;
};

/** Clockwise from the lower right, like `vertices` in geometry.ts. */
const CORNERS = ['southeast', 'south', 'southwest', 'northwest', 'north', 'northeast'];

/** For example "forest 6, pasture 8, hills 3", or "north corner of forest 6, coast". */
export const vertexLabel = (board: Board, id: VertexId): string => {
  const harbor = board.harbors.find(({ edge }) => EDGES[edge]!.vertices.includes(id));
  const parts = VERTICES[id]!.hexes.map((hex) => hexLabel(board, hex));
  // Two corners can touch the same single hex, so those also need a direction.
  if (parts.length === 1) {
    const hex = HEXES[VERTICES[id]!.hexes[0]!]!;
    parts[0] = `${CORNERS[hex.vertices.indexOf(id)]} corner of ${parts[0]}`;
  }
  if (parts.length < 3) parts.push('coast');
  if (harbor) parts.push(harborLabel(harbor));
  return parts.join(', ');
};

const SIDES = ['east', 'southeast', 'southwest', 'west', 'northwest', 'northeast'];

export const edgeLabel = (board: Board, id: EdgeId): string => {
  const [first, second] = EDGES[id]!.hexes as [HexId, HexId?];
  if (second !== undefined) {
    return `between ${hexLabel(board, first)} and ${hexLabel(board, second)}`;
  }
  const hex = hexPoint(first);
  const edge = edgePlace(id);
  const sixth = Math.round(Math.atan2(edge.y - hex.y, edge.x - hex.x) / (Math.PI / 3));
  return `${SIDES[(sixth + 6) % 6]} coast of ${hexLabel(board, first)}`;
};

const ownerOf = (player: PlayerId): string => (player === HUMAN ? 'your' : `${nameOf(player)}'s`);
const sentence = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

/** For example "Maren's settlement, forest 6, pasture 8, hills 3". */
export const houseLabel = (board: Board, { player, kind }: Building, id: VertexId): string =>
  sentence(`${ownerOf(player)} ${kind}, ${vertexLabel(board, id)}`);

/** For example "Your road, between forest 6 and hills 3". */
export const roadLabel = (board: Board, player: PlayerId, id: EdgeId): string =>
  sentence(`${ownerOf(player)} road, ${edgeLabel(board, id)}`);

/** The hex, and who has buildings there: what matters when moving the robber. */
export const hexTargetLabel = (
  board: Board,
  buildings: readonly (Building | null)[],
  id: HexId,
): string => {
  const owners = HEXES[id]!.vertices.flatMap((vertex) => {
    const building = buildings[vertex];
    return building ? [`${ownerOf(building.player)} ${building.kind}`] : [];
  });
  return [hexLabel(board, id), ...(owners.length ? owners : ['no buildings'])].join(', ');
};

/** Chances out of 36 that a roll pays out at this corner, counting each hex. */
export const vertexPips = (board: Board, id: VertexId): number =>
  VERTICES[id]!.hexes.reduce((sum, hex) => sum + pips(board.hexes[hex]!.number), 0);
