import { memo, useState } from 'react';
import type { Building, EdgeId, HexId, PlayerId, VertexId } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { CityPiece, RoadPiece, RobberPiece, SettlementPiece } from '../art/pieces.tsx';
import { at, edgePlace, hexPoint, vertexPoint } from './layout.ts';

/** `fresh` pieces drop onto the board; those already there when the board opens do not. */
const useDropClass = (fresh: boolean) => {
  const [drop] = useState(fresh);
  return drop ? 'piece piece-drop' : 'piece';
};

export const Road = memo(
  ({ edge, player, fresh }: { edge: EdgeId; player: PlayerId; fresh: boolean }) => {
    const place = edgePlace(edge);
    return (
      <g transform={at(place)} role="img" aria-label={`${playerStyle(player).name} road`}>
        <g className={useDropClass(fresh)}>
          <RoadPiece player={player} angle={place.angle} />
        </g>
      </g>
    );
  },
);

interface HouseProps {
  vertex: VertexId;
  player: PlayerId;
  kind: Building['kind'];
  fresh: boolean;
}

export const House = memo(({ vertex, player, kind, fresh }: HouseProps) => (
  <g
    transform={at(vertexPoint(vertex))}
    role="img"
    aria-label={`${playerStyle(player).name} ${kind}`}
  >
    <g className={useDropClass(fresh)}>
      {kind === 'city' ? <CityPiece player={player} /> : <SettlementPiece player={player} />}
    </g>
  </g>
));

/** Up and left of the number chip, so the number it blocks stays readable. */
export const robberPoint = (hex: HexId) => {
  const { x, y } = hexPoint(hex);
  return { x: x - 42, y: y + 3 };
};

export const Robber = ({ hex }: { hex: HexId }) => {
  const { x, y } = robberPoint(hex);
  return (
    <g
      className="robber"
      style={{ transform: `translate(${x}px, ${y}px)` }}
      role="img"
      aria-label="Robber"
    >
      <RobberPiece />
    </g>
  );
};
