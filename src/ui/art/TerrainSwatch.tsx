import { useId } from 'react';
import type { Terrain } from '../../engine/types.ts';
import { TERRAIN_COLORS, TerrainArt } from './terrain.tsx';

const HEX = 'M0-91 78.8-45.5V45.5L0 91-78.8 45.5V-45.5Z';

/** One loose terrain tile, for palettes and explanations. */
export const TerrainSwatch = ({ terrain, size = 48 }: { terrain: Terrain; size?: number }) => {
  const clip = useId();
  const { ground, rim, side } = TERRAIN_COLORS[terrain];
  return (
    <svg
      width={size}
      height={size}
      viewBox="-103 -98 206 206"
      aria-hidden="true"
      focusable="false"
      style={{ flex: 'none' }}
    >
      <clipPath id={clip}>
        <path d={HEX} />
      </clipPath>
      <path
        d={HEX}
        transform="translate(0 10)"
        fill={side}
        stroke="#1b110b"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d={HEX} fill={ground} />
      <g clipPath={`url(#${clip})`}>
        <TerrainArt terrain={terrain} seed={3} />
      </g>
      <path d={HEX} fill="none" stroke={rim} strokeWidth="8" strokeLinejoin="round" />
    </svg>
  );
};
