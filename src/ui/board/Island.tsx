import { memo } from 'react';
import type { Board, Harbor } from '../../engine/types.ts';
import { ResourceArt } from '../art/ResourceIcon.tsx';
import { harborLabel, hexLabel } from './labels.ts';
import { COAST_PATH, at, harborPlace, hexPath, hexPoint } from './layout.ts';
import { TERRAIN_COLORS, TerrainArt } from '../art/terrain.tsx';

const TILE = hexPath(94);
const TILE_ART = hexPath(91);
const TILE_THICKNESS = 9;

/** Depth lines, as on a sea chart, then the wooden slab the tiles sit on. */
const Slab = ({ id }: { id: string }) => (
  <g strokeLinejoin="round">
    <g fill="none" stroke="var(--sea-shallow)">
      <path d={COAST_PATH} strokeWidth="250" opacity="0.2" />
      <path d={COAST_PATH} strokeWidth="170" opacity="0.32" />
      <path d={COAST_PATH} strokeWidth="96" opacity="0.6" />
    </g>
    <path d={COAST_PATH} fill="none" stroke="var(--sea-foam)" strokeWidth="60" opacity="0.4" />
    <path
      d={COAST_PATH}
      transform="translate(8 30)"
      stroke="#02181c"
      strokeWidth="34"
      opacity="0.7"
      filter={`url(#${id}-soft)`}
    />
    <path
      d={COAST_PATH}
      transform="translate(0 19)"
      fill="#3c2616"
      stroke="#3c2616"
      strokeWidth="38"
    />
    <path d={COAST_PATH} transform="translate(0 9)" fill="none" stroke="#6b482c" strokeWidth="38" />
    <path d={COAST_PATH} fill="#4b301d" stroke="#d9b886" strokeWidth="38" />
    <path d={COAST_PATH} fill="none" stroke="#b58c59" strokeWidth="27" />
    <path d={COAST_PATH} fill="none" stroke="#cfa973" strokeWidth="24" />
  </g>
);

const Tile = ({ board, hex, id }: { board: Board; hex: number; id: string }) => {
  const { terrain } = board.hexes[hex]!;
  const { ground, rim, side } = TERRAIN_COLORS[terrain];
  return (
    <g transform={at(hexPoint(hex))} role="img" aria-label={hexLabel(board, hex)}>
      <path
        d={TILE}
        transform={`translate(0 ${TILE_THICKNESS})`}
        fill={side}
        stroke="#1b110b"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d={TILE} fill={ground} />
      <g clipPath={`url(#${id}-tile)`}>
        <TerrainArt terrain={terrain} seed={hex} />
      </g>
      <path d={hexPath(90)} fill="none" stroke={rim} strokeWidth="7" strokeLinejoin="round" />
      <path
        d={hexPath(93)}
        fill="none"
        stroke={`url(#${id}-bevel)`}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </g>
  );
};

/** Two trading arrows: "any resource". */
const SwapArt = () => (
  <g fill="#cf4630" stroke="#21150d" strokeWidth="1.6" strokeLinejoin="round">
    <path d="M4 8H18V3L29 11 18 19V14H4Z" />
    <path d="M28 18H14V13L3 21 14 29V24H28Z" fill="#1f7378" />
  </g>
);

const HarborBoat = ({ harbor }: { harbor: Harbor }) => {
  const { boat, jetties } = harborPlace(harbor.edge);
  const jetty = jetties.map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join('');
  return (
    <g role="img" aria-label={harborLabel(harbor)}>
      <g fill="none">
        <path
          d={jetty}
          transform="translate(2 9)"
          stroke="#02181c"
          strokeWidth="13"
          opacity="0.4"
        />
        <path d={jetty} transform="translate(0 4)" stroke="#3c2616" strokeWidth="14" />
        <path d={jetty} stroke="#1b110b" strokeWidth="15" />
        <path d={jetty} stroke="#c39a66" strokeWidth="11" strokeDasharray="6 1.8" />
      </g>
      <g transform={at(boat)}>
        <path d="M-44 28Q0 46 48 28 30 16-30 18Z" fill="#02181c" opacity="0.45" />
        <path d="M0-56V6" stroke="#1b110b" strokeWidth="6" strokeLinecap="round" />
        <path
          d="M-25-49Q0-55 25-49 31-28 25-7 0-1-25-7-19-28-25-49Z"
          fill="#fbf0da"
          stroke="#1b110b"
          strokeWidth="2.5"
        />
        <path d="M17-51Q23-28 17-5L25-7Q31-28 25-49Z" fill="#d6c199" />
        <g transform="translate(-17.5 -46) scale(1.12)">
          {harbor.kind === 'any' ? <SwapArt /> : <ResourceArt resource={harbor.kind} />}
        </g>
        <path
          d="M-46-2Q0 6 46-2 44 26 24 32H-24Q-44 26-46-2Z"
          fill="#7a4a2a"
          stroke="#1b110b"
          strokeWidth="2.5"
        />
        <path d="M-44 2Q0 10 44 2" fill="none" stroke="#bd8450" strokeWidth="3" />
        <text className="harbor-rate" y="25">
          {harbor.kind === 'any' ? '3:1' : '2:1'}
        </text>
        <path
          d="M-50 32q9-7 18 0t18 0 18 0 18 0 18 0 10-4"
          fill="none"
          stroke="var(--sea-foam)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.75"
        />
      </g>
    </g>
  );
};

/** Everything that never changes during a game. Memoized: it is most of the drawing. */
export const Island = memo(({ board, id }: { board: Board; id: string }) => (
  <>
    <defs>
      <filter id={`${id}-soft`} x="-15%" y="-15%" width="130%" height="130%">
        <feGaussianBlur stdDeviation="14" />
      </filter>
      <clipPath id={`${id}-tile`}>
        <path d={TILE_ART} />
      </clipPath>
      <linearGradient id={`${id}-bevel`} x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stopColor="#fff6dc" stopOpacity="0.85" />
        <stop offset="0.45" stopColor="#fff6dc" stopOpacity="0.1" />
        <stop offset="1" stopColor="#1b110b" stopOpacity="0.55" />
      </linearGradient>
    </defs>
    <Slab id={id} />
    {board.harbors.map((harbor) => (
      <HarborBoat key={harbor.edge} harbor={harbor} />
    ))}
    {board.hexes.map((_, hex) => (
      <Tile key={hex} board={board} hex={hex} id={id} />
    ))}
  </>
));
