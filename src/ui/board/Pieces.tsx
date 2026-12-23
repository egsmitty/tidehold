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
  <g
    className={late ? 'landing landing-late' : 'landing'}
    transform="scale(0.65)"
    aria-hidden="true"
  >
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
      <rect className="lit-road-halo" x="-30" y="-12" width="60" height="26" rx="12" />
      <rect className="lit-road-core" x="-19" y="-6" width="38" height="12" rx="3" />
    </g>
  );
};

interface HouseProps {
  vertex: VertexId;
  player: PlayerId;
  kind: Building['kind'];
  fresh: boolean;
  /** Its place in the winner's celebration, if there is one. */
  cheer: number | null;
  /** Whose it is and where, for screen readers. */
  label: string;
}

export const House = memo(({ vertex, player, kind, fresh, cheer, label }: HouseProps) => {
  const { arriving, settle } = useArrival(fresh);
  const city = kind === 'city';
  return (
    <g transform={at(vertexPoint(vertex))} role="img" aria-label={label}>
      {arriving && <Landing y={city ? 24 : 18} late={city} onEnd={settle} />}
      <g
        className={cheer === null ? 'piece' : 'piece piece-cheer'}
        style={cheer === null ? undefined : ({ '--order': cheer } as CSSProperties)}
      >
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

/** On top of the number it blocks, clear of the corners and edges of the hex. */
export const ROBBER_SHIFT = { x: 3, y: 27 };
export const robberPoint = (hex: HexId) => {
  const { x, y } = hexPoint(hex);
  return { x: x + ROBBER_SHIFT.x, y: y + ROBBER_SHIFT.y };
};

/** Glides to a new hex, hopping over what stands between. */
export const Robber = ({
  hex,
  label,
  idle,
  leaving,
}: {
  hex: HexId;
  label: string;
  /** Nothing near it can be clicked, so it may take the pointer itself. */
  idle: boolean;
  /** A new hex is being chosen for it. */
  leaving: boolean;
}) => {
  const { x, y } = robberPoint(hex);
  const [start] = useState(hex);
  const [moved, setMoved] = useState(false);
  if (hex !== start && !moved) setMoved(true);
  return (
    <g
      className={`robber${idle ? ' is-idle' : ''}${leaving ? ' is-leaving' : ''}`}
      style={{ transform: `translate(${x}px, ${y}px)` }}
      role="img"
      aria-label={label}
    >
      {moved && (
        <g key={`dust-${hex}`} className="landing-robber">
          <Landing y={24} />
        </g>
      )}
      <g className="robber-body">
        <RobberShadow />
        <g key={hex} className={moved ? 'robber-hop' : undefined}>
          <RobberPiece />
        </g>
      </g>
    </g>
  );
};
