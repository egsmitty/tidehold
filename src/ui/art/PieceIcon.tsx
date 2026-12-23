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
    viewBox={{ road: '-46 -42 92 92', settlement: '-40 -43 86 86', city: '-54 -72 110 110' }[kind]}
    aria-hidden="true"
    focusable="false"
    style={{ flex: 'none' }}
  >
    {kind === 'road' && <RoadPiece player={player} angle={-30} />}
    {kind === 'settlement' && <SettlementPiece player={player} />}
    {kind === 'city' && <CityPiece player={player} />}
  </svg>
);
