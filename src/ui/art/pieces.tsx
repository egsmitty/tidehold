import type { PlayerId } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { EmblemShape } from './emblems.tsx';

/**
 * Wooden pieces in board units (a hex side is 100). Light comes from the upper left:
 * roofs are lit, right-hand walls are shaded. Each piece is centered on its spot.
 */
const OUTLINE = { stroke: '#1b110b', strokeWidth: 2.5, strokeLinejoin: 'round' } as const;

const Badge = ({ player, x, y, size }: Record<'player' | 'x' | 'y' | 'size', number>) => {
  const { emblem, ink } = playerStyle(player);
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`}>
      <EmblemShape name={emblem} fill={ink} />
    </g>
  );
};

export const SettlementPiece = ({ player }: { player: PlayerId }) => {
  const { color, light, dark } = playerStyle(player);
  return (
    <g>
      <path d="M-24 17H25l11 8H-12Z" fill="#0a0704" opacity="0.32" />
      <path d="M10-7H25V18H10Z" fill={dark} {...OUTLINE} />
      <path d="M-24 18V-7L-7-26 10-7V18Z" fill={color} {...OUTLINE} />
      <path d="M-7-26H10L28-6H11Z" fill={light} {...OUTLINE} />
      <path d="M-24-6-7-26" stroke={light} strokeWidth="4.5" strokeLinecap="round" />
      <Badge player={player} x={-7} y={5} size={22} />
    </g>
  );
};

export const CityPiece = ({ player }: { player: PlayerId }) => {
  const { color, light, dark } = playerStyle(player);
  return (
    <g>
      <path d="M-34 21H34l12 9H-20Z" fill="#0a0704" opacity="0.32" />
      <path d="M-12-32H-5V22H-12Z" fill={dark} {...OUTLINE} />
      <path d="M-34 22V-32H-12V22Z" fill={color} {...OUTLINE} />
      <path d="M-37-31-22-54-2-31Z" fill={light} {...OUTLINE} />
      <path d="M-20-53-2-31H-12Z" fill={dark} />
      <path d="M-27-21h8v11h-8Z" fill="#1b110b" opacity="0.7" />
      <path d="M21-8H35V22H21Z" fill={dark} {...OUTLINE} />
      <path d="M-13 22V-8L4-28 21-8V22Z" fill={color} {...OUTLINE} />
      <path d="M4-28H20L38-7H22Z" fill={light} {...OUTLINE} />
      <path d="M-13-7 4-28" stroke={light} strokeWidth="4.5" strokeLinecap="round" />
      <Badge player={player} x={4} y={6} size={25} />
    </g>
  );
};

const ROAD_HALF_LENGTH = 32;
const ROAD_HALF_WIDTH = 9;
const ROAD_THICKNESS = 7;

/** A bar turned by `angle` degrees. Its thickness always points down the screen. */
export const RoadPiece = ({ player, angle }: { player: PlayerId; angle: number }) => {
  const { color, light, dark } = playerStyle(player);
  const turn = (angle * Math.PI) / 180;
  const corner = (along: number, across: number, drop: number) => {
    const x = along * Math.cos(turn) - across * Math.sin(turn);
    const y = along * Math.sin(turn) + across * Math.cos(turn) + drop;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };
  const [l, w] = [ROAD_HALF_LENGTH, ROAD_HALF_WIDTH];
  const bar = (drop: number) =>
    `M${corner(-l, -w, drop)}L${corner(l, -w, drop)}L${corner(l, w, drop)}L${corner(-l, w, drop)}Z`;
  return (
    <g>
      <path d={bar(ROAD_THICKNESS + 5)} fill="#0a0704" opacity="0.3" />
      <path
        d={bar(ROAD_THICKNESS) + bar(ROAD_THICKNESS / 2)}
        fill={dark}
        {...OUTLINE}
        strokeWidth="4"
      />
      <path d={bar(0)} fill={color} {...OUTLINE} />
      <path
        d={`M${corner(-l + 3, -w + 3, 0)}L${corner(l - 3, -w + 3, 0)}`}
        stroke={light}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <Badge player={player} x={0} y={0} size={16} />
    </g>
  );
};

export const RobberShadow = () => (
  <ellipse cx="6" cy="25" rx="27" ry="8" fill="#0a0704" opacity="0.4" />
);

/** The robber is a wrecker: a hooded figure whose false lantern lures ships onto the rocks. */
export const RobberPiece = ({ shadow = true }: { shadow?: boolean }) => (
  <g>
    {shadow && <RobberShadow />}
    <path d="M-22 20C-22 28 22 28 22 20V15H-22Z" fill="#2b3036" {...OUTLINE} />
    <path
      d="M0-46C-13-45-16-34-14-25-20-14-22 2-22 16-14 22 14 22 22 16 22 2 20-14 14-25 16-34 13-45 0-46Z"
      fill="#6d7780"
      {...OUTLINE}
    />
    <path
      d="M0-46C13-45 16-34 14-25 20-14 22 2 22 16 18 19 11 20 4 20.5 10 4 9-12 5-24Z"
      fill="#465059"
    />
    <path d="M-9-30C-9-39 9-39 9-30 9-22 4-18 0-18S-9-22-9-30Z" fill="#14100d" />
    <path d="M-5-29h2.5M2.5-29H5" stroke="#f6c453" strokeWidth="3" strokeLinecap="round" />
    <path d="M-20-8-6-4" stroke="#2b3036" strokeWidth="5" strokeLinecap="round" />
    <circle cx="-20" cy="4" r="14" fill="#f6c453" opacity="0.28" />
    <path d="M-26-2h12l2 14h-16Z" fill="#f6c453" {...OUTLINE} />
    <path d="M-20-9v7M-20-2v14" stroke="#1b110b" strokeWidth="2.5" />
  </g>
);
