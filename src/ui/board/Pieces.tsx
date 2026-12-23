import { memo, useState, type CSSProperties } from 'react';
import type { Building, EdgeId, HexId, PlayerId, VertexId } from '../../engine/types.ts';
import {
  CityPiece,
  RoadPiece,
  RobberPiece,
  RobberShadow,
  SettlementPiece,
} from '../art/pieces.tsx';
import { at, edgePlace, hexPoint, vertexPoint } from './layout.ts';

/** Whether a piece was put down just now. Those already there when the board opens stay put. */
const useArrival = (fresh: boolean) => {
  const [arriving, setArriving] = useState(fresh);
  return { arriving, settle: () => setArriving(false) };
};

/** Specks thrown up where a piece lands: direction and size, in board units. */
const DUST = [
  [-46, 4, 8],
  [-32, 14, 11],
  [-12, 20, 7],
  [14, 21, 9],
  [33, 13, 11],
  [47, 3, 7],
] as const;

/** The shadow gathering under a falling piece, and the dust when it touches down. */
const Landing = ({ y, late, onEnd }: { y: number; late?: boolean; onEnd?: () => void }) => (
  <g className={late ? 'landing landing-late' : 'landing'} aria-hidden="true">
    <ellipse className="landing-shadow" cx="4" cy={y} rx="34" ry="12" />
    {DUST.map(([x, down, r], i) => (
      <circle
        key={x}
        className="dust"
        cy={y}
        r={r}
        style={{ '--dx': `${x}px`, '--dy': `${down - 14}px` } as CSSProperties}
        onAnimationEnd={i === DUST.length - 1 ? onEnd : undefined}
      />
    ))}
  </g>
);

export const Road = memo(
  ({
    edge,
    player,
    fresh,
    label,
  }: {
    edge: EdgeId;
    player: PlayerId;
    fresh: boolean;
    label: string;
  }) => {
    const place = edgePlace(edge);
    const { arriving, settle } = useArrival(fresh);
    return (
      <g transform={at(place)} role="img" aria-label={label}>
        {arriving && <Landing y={8} onEnd={settle} />}
        <g className={arriving ? 'piece piece-drop piece-drop-road' : 'piece'}>
          <RoadPiece player={player} angle={place.angle} />
        </g>
      </g>
    );
  },
);

/** A glint that runs along the road that just became the longest. */
export const LitRoad = ({ edge, order }: { edge: EdgeId; order: number }) => {
  const place = edgePlace(edge);
  return (
    <g
      className="lit-road"
      style={{ '--order': order } as CSSProperties}
      transform={`${at(place)} rotate(${place.angle.toFixed(1)})`}
      aria-hidden="true"
    >
      <rect className="lit-road-halo" x="-47" y="-17" width="94" height="34" rx="15" />
      <rect className="lit-road-core" x="-33" y="-10" width="66" height="20" rx="4" />
    </g>
  );
};

interface HouseProps {
  vertex: VertexId;
  player: PlayerId;
  kind: Building['kind'];
  fresh: boolean;
  cheer: boolean;
  /** Whose it is and where, for screen readers. */
  label: string;
}

export const House = memo(({ vertex, player, kind, fresh, cheer, label }: HouseProps) => {
  const { arriving, settle } = useArrival(fresh);
  const city = kind === 'city';
  return (
    <g transform={at(vertexPoint(vertex))} role="img" aria-label={label}>
      {arriving && <Landing y={city ? 24 : 18} late={city} onEnd={settle} />}
      <g className={cheer ? 'piece piece-cheer' : 'piece'}>
        <g className={arriving ? `piece-drop${city ? ' piece-drop-city' : ''}` : undefined}>
          {city ? <CityPiece player={player} /> : <SettlementPiece player={player} />}
        </g>
      </g>
      {arriving && city && (
        <g className="piece piece-lift" aria-hidden="true">
          <SettlementPiece player={player} />
        </g>
      )}
    </g>
  );
});

/** Up and left of the number chip, so the number it blocks stays readable. */
export const robberPoint = (hex: HexId) => {
  const { x, y } = hexPoint(hex);
  return { x: x - 42, y: y + 3 };
};

/** Glides to a new hex, hopping over what stands between. */
export const Robber = ({ hex, label }: { hex: HexId; label: string }) => {
  const { x, y } = robberPoint(hex);
  const [start] = useState(hex);
  const [moved, setMoved] = useState(false);
  if (hex !== start && !moved) setMoved(true);
  return (
    <g
      className="robber"
      style={{ transform: `translate(${x}px, ${y}px)` }}
      role="img"
      aria-label={label}
    >
      {moved && (
        <g key={`dust-${hex}`} className="landing-robber">
          <Landing y={24} />
        </g>
      )}
      <RobberShadow />
      <g key={hex} className={moved ? 'robber-hop' : undefined}>
        <RobberPiece shadow={false} />
      </g>
    </g>
  );
};
