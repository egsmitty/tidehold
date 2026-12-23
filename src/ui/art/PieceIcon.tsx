import type { PlayerId } from '../../engine/types.ts';
import { CityPiece, RoadPiece, SettlementPiece } from './pieces.tsx';

interface PieceIconProps {
  kind: 'road' | 'settlement' | 'city';
  player: PlayerId;
  size?: number;
}

/** The same drawings as on the board, framed as an icon. */
export const PieceIcon = ({ kind, player, size = 36 }: PieceIconProps) => (
  <svg
    width={size}
    height={size}
    viewBox={{ road: '-40 -36 80 80', settlement: '-32 -36 70 70', city: '-44 -60 94 94' }[kind]}
    aria-hidden="true"
    focusable="false"
    style={{ flex: 'none' }}
  >
    {kind === 'road' && <RoadPiece player={player} angle={-30} />}
    {kind === 'settlement' && <SettlementPiece player={player} />}
    {kind === 'city' && <CityPiece player={player} />}
  </svg>
);
