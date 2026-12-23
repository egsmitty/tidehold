import { useMemo, useState } from 'react';
import { TERRAIN_RESOURCE } from '../../engine/constants.ts';
import { VERTICES } from '../../engine/geometry.ts';
import type { Action, Board, VertexId } from '../../engine/types.ts';
import { vertexPips } from '../board/labels.ts';
import type { BoardTargets } from '../board/types.ts';
import { HUMAN, type GameController, type GameSnapshot } from '../game/controller.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { describeAction } from '../text/describe.ts';
import type { Tool } from './Tray.tsx';

/** A legal board move and the spot it happens at. */
type Placement = { action: Action; spot: number };

const placementsFor = (
  { view, legal }: GameSnapshot,
  tool: Tool | null,
): { kind: BoardTargets['kind']; ghost: BoardTargets['ghost']; moves: Placement[] } | null => {
  const { kind } = view.phase;
  if (kind === 'movingRobber')
    return {
      kind: 'hex',
      ghost: 'robber',
      moves: legal.flatMap((a) => (a.type === 'moveRobber' ? [{ action: a, spot: a.hex }] : [])),
    };
  if (kind === 'setupRoad' || kind === 'roadBuilding' || (kind === 'actions' && tool === 'road'))
    return {
      kind: 'edge',
      ghost: 'road',
      moves: legal.flatMap((a) => (a.type === 'buildRoad' ? [{ action: a, spot: a.edge }] : [])),
    };
  if (kind === 'setupSettlement' || (kind === 'actions' && tool === 'settlement'))
    return {
      kind: 'vertex',
      ghost: 'settlement',
      moves: legal.flatMap((a) =>
        a.type === 'buildSettlement' ? [{ action: a, spot: a.vertex }] : [],
      ),
    };
  if (kind === 'actions' && tool === 'city')
    return {
      kind: 'vertex',
      ghost: 'city',
      moves: legal.flatMap((a) => (a.type === 'buildCity' ? [{ action: a, spot: a.vertex }] : [])),
    };
  return null;
};

/** "9 dots: rock, sheep, brick", or nothing for a corner that earns nothing. */
const yieldOf = (board: Board, vertex: VertexId): string => {
  const dots = vertexPips(board, vertex);
  if (dots === 0) return '';
  const names = VERTICES[vertex]!.hexes.flatMap((hex) => {
    const { terrain, number } = board.hexes[hex]!;
    const resource = TERRAIN_RESOURCE[terrain];
    return resource && number !== null ? [RESOURCE_NAMES[resource]] : [];
  });
  return `${dots} ${dots === 1 ? 'dot' : 'dots'}: ${[...new Set(names)].join(', ')}`;
};

const questionFor = (action: Action, board: Board): string => {
  const earns = action.type === 'buildSettlement' && yieldOf(board, action.vertex);
  // The hexes are lit on the board, so the line can say what they give instead of naming them.
  return earns ? `Build a settlement here? ${earns}.` : `${describeAction(action, board)}?`;
};

/** Where something can be placed now, and which of those spots are chosen but not yet confirmed. */
export const usePlacement = (
  snapshot: GameSnapshot,
  controller: GameController,
  tool: Tool | null,
  /** Nothing can be placed for the moment. */
  waiting: boolean,
) => {
  const { view } = snapshot;
  const { phase } = view;
  const [picks, setPicks] = useState<readonly number[]>([]);
  const open = useMemo(
    () => (snapshot.yourMove && !waiting ? placementsFor(snapshot, tool) : null),
    [snapshot, tool, waiting],
  );
  /** Road Builder's roads can be chosen together: the first may open spots for the second. */
  const freeRoads = phase.kind === 'roadBuilding' ? phase.remaining : null;
  const first = open?.moves.find((move) => move.spot === picks[0]) ?? null;
  const placements = useMemo(() => {
    if (!open || !first || freeRoads !== 2) return open;
    const next = placementsFor({ ...snapshot, legal: controller.legalAfter([first.action]) }, null);
    return { ...open, moves: [first, ...(next?.moves ?? [])] };
  }, [open, first, freeRoads, snapshot, controller]);
  // A choice can outlive the position it was made in, for example when a turn ends.
  const chosen = picks.flatMap(
    (spot) => placements?.moves.find((move) => move.spot === spot) ?? [],
  );
  const targets = useMemo<BoardTargets | null>(
    () =>
      placements && {
        kind: placements.kind,
        ghost: placements.ghost,
        ids: placements.moves.map((move) => move.spot),
        player: HUMAN,
      },
    [placements],
  );

  /** Only one road fits: there is no piece or no spot for a second. */
  const lastRoadNote =
    freeRoads !== 2
      ? null
      : view.players[HUMAN]!.stock.roads === 1
        ? 'You have only 1 road piece left, so you build 1 road.'
        : first && placements!.moves.length === 1
          ? 'No other spot is free, so you build 1 road.'
          : null;
  const freeRoad = freeRoads === null ? null : { road: 3 - freeRoads, of: lastRoadNote ? 1 : 2 };

  const chosenText =
    chosen.length === 2
      ? 'Build both roads?'
      : chosen.length === 1 && freeRoads === 2 && !lastRoadNote
        ? 'Now choose the second road.'
        : chosen[0] && questionFor(chosen[0].action, view.board);

  return {
    targets,
    picks,
    chosen,
    /** What the choice so far would do, as a question or a next step. */
    text: chosenText,
    freeRoads,
    /** The free road being placed, and out of how many. */
    freeRoad,
    lastRoadNote,
    /** Returns true when the spot was chosen already, which means it is confirmed. */
    choose: (spot: number): boolean => {
      const spots = chosen.map((move) => move.spot);
      if (spots.includes(spot)) return true;
      const most = lastRoadNote ? 1 : (freeRoads ?? 1);
      // With enough chosen, the last one moves.
      setPicks(spots.length < most ? [...spots, spot] : [...spots.slice(0, -1), spot]);
      return false;
    },
    undo: () => setPicks(picks.slice(0, -1)),
    clear: () => setPicks([]),
  };
};
