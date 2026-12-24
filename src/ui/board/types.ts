import type { Board, Building, EdgeId, HexId, PlayerId } from '../../engine/types.ts';

export type GhostKind = 'settlement' | 'city' | 'road' | 'robber' | 'none';

export interface BoardTargets {
  kind: 'vertex' | 'edge' | 'hex';
  /** Legal spots, as ids of that kind. */
  ids: number[];
  /** The piece shown on hover. 'none' is for the board editor, which paints tiles and harbors. */
  ghost: GhostKind;
  player: PlayerId;
}

export interface BoardSpot {
  kind: BoardTargets['kind'];
  id: number;
}

export interface BoardViewProps {
  board: Board;
  /** null while there is no robber to show, as in a board preview. */
  robber: HexId | null;
  /** Indexed by VertexId. */
  buildings: readonly (Building | null)[];
  /** Indexed by EdgeId. */
  roads: readonly (PlayerId | null)[];
  targets?: BoardTargets | null;
  /** The target awaiting confirmation. */
  selected?: number | null;
  /** More targets already chosen, when several are confirmed together. */
  picked?: readonly number[];
  onSelect?: (id: number) => void;
  /** Show the pip total on each vertex target. */
  showPips?: boolean;
  /** Where the coach would go. */
  advised?: BoardSpot | null;
  /** The number just rolled; its hexes light up. */
  highlightNumber?: number | null;
  /** Roads to light up one after another, in order. */
  litRoad?: readonly EdgeId[];
  /** This player's buildings jump for joy. */
  cheering?: PlayerId | null;
  reducedMotion?: boolean;
}
