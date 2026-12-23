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
    viewBox={
      { road: '-27 -25 54 54', settlement: '-24.5 -26.5 53 53', city: '-33 -37.3 67.3 67.3' }[kind]
    }
    aria-hidden="true"
    focusable="false"
    style={{ flex: 'none' }}
  >
    {kind === 'road' && <RoadPiece player={player} angle={-30} />}
    {kind === 'settlement' && <SettlementPiece player={player} />}
    {kind === 'city' && <CityPiece player={player} />}
  </svg>
);
