import { at, edgePlace, hexPoint, vertexPoint } from './layout.ts';
import type { BoardSpot } from './types.ts';

const POINT_OF = { vertex: vertexPoint, edge: edgePlace, hex: hexPoint };
/** How far above the spot the tip of the arrow ends, to leave the mark or number in view. */
const CLEAR = { vertex: 34, edge: 26, hex: 44 };

/** An arrow over the spot that the coach is talking about. */
export const CoachMark = ({ spot: { kind, id } }: { spot: BoardSpot }) => {
  const { x, y } = POINT_OF[kind](id);
  return (
    <g className="coach-mark" transform={at({ x, y: y - CLEAR[kind] })} data-spot={`${kind}-${id}`}>
      <title>The coach points here</title>
      <path d="M0 0L-26-30H-11V-64H11V-30H26Z" />
    </g>
  );
};
