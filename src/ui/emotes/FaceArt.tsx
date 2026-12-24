import type { ReactNode } from 'react';
import type { FaceId } from './emotes.ts';

const INK = '#1b110b';
const LINE = {
  stroke: INK,
  strokeWidth: 4.5,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const;

/** Tufts around the head. */
const WOOL =
  'M50 4C58-3 71 1 74 9 85 7 95 16 92 27 101 34 100 48 91 53 92 66 80 74 70 70H30C20 74 8 66 9 53 0 48-1 34 8 27 5 16 15 7 26 9 29 1 42-3 50 4Z';

const Sheep = ({ skin = '#3a2a22', children }: { skin?: string; children: ReactNode }) => (
  <g>
    <path d={WOOL} fill="#fbf3e2" {...LINE} />
    <path
      d="M24 42C10 36 0 42-3 52 6 60 18 58 26 52ZM76 42C90 36 100 42 103 52 94 60 82 58 74 52Z"
      fill={skin}
      {...LINE}
    />
    <path
      d="M50 24C70 24 78 36 77 52 76 76 66 94 50 94S24 76 23 52C22 36 30 24 50 24Z"
      fill={skin}
      {...LINE}
    />
    <path
      d="M30 27C34 12 66 12 70 27 62 34 56 27 50 33 44 27 38 34 30 27Z"
      fill="#fbf3e2"
      {...LINE}
    />
    {children}
  </g>
);

const White = ({ x, y = 48, r = 9.5 }: { x: number; y?: number; r?: number }) => (
  <circle cx={x} cy={y} r={r} fill="#fff" {...LINE} strokeWidth="3" />
);
const Dot = ({ x, y = 49, r = 4 }: { x: number; y?: number; r?: number }) => (
  <circle cx={x} cy={y} r={r} fill={INK} />
);
const stroke = (d: string, color = '#fff', width = 5) => (
  <path
    d={d}
    fill="none"
    stroke={color}
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);
const TEAR = 'M0-9C5-2 7 2 7 6A7 7 0 0 1-7 6C-7 2-5-2 0-9Z';
const HEART = 'M0 9C-14-1-11-12-4-11-1-11 0-8 0-6 0-8 1-11 4-11 11-12 14-1 0 9Z';

const ART: Record<FaceId, ReactNode> = {
  laugh: (
    <Sheep>
      {stroke('M29 51 37 44 45 51M55 51 63 44 71 51')}
      <path d="M31 62H69C68 82 60 88 50 88S32 82 31 62Z" fill="#8c1c1c" {...LINE} strokeWidth="3" />
      <path d="M33 63H67L66 69H34Z" fill="#fff" />
      <path d="M39 81C44 74 56 74 61 81 57 87 43 87 39 81Z" fill="#f0788a" />
      <path
        className="face-tear"
        d={TEAR}
        transform="translate(20 58) rotate(30) scale(.9)"
        fill="#6fc3ef"
        {...LINE}
        strokeWidth="2.5"
      />
      <path
        className="face-tear"
        d={TEAR}
        transform="translate(80 58) rotate(-30) scale(.9)"
        fill="#6fc3ef"
        {...LINE}
        strokeWidth="2.5"
      />
    </Sheep>
  ),
  love: (
    <Sheep>
      {[36, 64].map((x) => (
        <path
          key={x}
          d={HEART}
          transform={`translate(${x} 50) scale(1.15)`}
          fill="#ff3d5e"
          stroke={INK}
          strokeWidth="2.5"
        />
      ))}
      {stroke('M37 70Q50 84 63 70')}
      <path
        d={HEART}
        transform="translate(92 12) rotate(16) scale(1.1)"
        fill="#ff3d5e"
        {...LINE}
        strokeWidth="3"
      />
    </Sheep>
  ),
  cool: (
    <Sheep>
      <path
        d="M20 40H80L77 55C74 63 58 63 55 52L52 47H48L45 52C42 63 26 63 23 55Z"
        fill="#0e0e14"
        {...LINE}
        strokeWidth="3"
      />
      {stroke('M29 46 36 54M61 46 68 54', '#8fd4ff', 3.5)}
      {stroke('M38 73Q54 82 65 69')}
    </Sheep>
  ),
  wow: (
    <Sheep>
      <White x={35} r={12} />
      <White x={65} r={12} />
      <Dot x={35} y={48} r={3.2} />
      <Dot x={65} y={48} r={3.2} />
      <ellipse cx="50" cy="77" rx="8.5" ry="11" fill="#8c1c1c" {...LINE} strokeWidth="3" />
      {stroke('M22 32 32 28M78 32 68 28', '#fff', 4)}
    </Sheep>
  ),
  cry: (
    <Sheep>
      {stroke('M27 47Q35 55 44 47M56 47Q65 55 73 47')}
      {stroke('M27 40 41 36M73 40 59 36', '#fff', 4)}
      <path
        d="M29 54C24 66 23 80 27 95H39C36 80 37 66 40 55ZM71 54C76 66 77 80 73 95H61C64 80 63 66 60 55Z"
        fill="#6fc3ef"
        {...LINE}
        strokeWidth="2.5"
      />
      <path
        d="M41 84Q50 66 59 84Z"
        fill="#8c1c1c"
        stroke="#fff"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </Sheep>
  ),
  angry: (
    <Sheep skin="#a52a1c">
      <path
        d="M24 44 45 52C44 62 28 64 26 54ZM76 44 55 52C56 62 72 64 74 54Z"
        fill="#fff"
        {...LINE}
        strokeWidth="3"
      />
      <Dot x={37} y={54} />
      <Dot x={63} y={54} />
      {stroke('M23 39 46 49M77 39 54 49', INK, 6)}
      <path d="M34 82Q50 66 66 82L63 87H37Z" fill="#fff" {...LINE} strokeWidth="3" />
      {stroke('M44 75V86M50 74V86M56 75V86', INK, 2.5)}
      <path
        className="face-steam"
        d="M8 18C0 14 0 4 8 5 10-3 20-2 19 6 26 8 23 18 16 17ZM92 18C100 14 100 4 92 5 90-3 80-2 81 6 74 8 77 18 84 17Z"
        fill="#fff"
        {...LINE}
        strokeWidth="3"
      />
    </Sheep>
  ),
  sleepy: (
    <Sheep>
      {stroke('M27 49H43M57 49H73')}
      <ellipse cx="50" cy="76" rx="12" ry="10" fill="#8c1c1c" {...LINE} strokeWidth="3" />
      <g
        className="face-steam"
        fill="none"
        stroke="#fff"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M78 14H92L79 29H94" stroke={INK} strokeWidth="10" />
        <path d="M78 14H92L79 29H94" strokeWidth="5" />
        <path d="M97-4H106L98 6H108" stroke={INK} strokeWidth="8" />
        <path d="M97-4H106L98 6H108" strokeWidth="3.5" />
      </g>
    </Sheep>
  ),
  robber: (
    <g>
      <path
        d="M50-2C18-2 12 22 15 40 8 56 2 74 0 96H100C98 74 92 56 85 40 88 22 82-2 50-2Z"
        fill="#8995a0"
        {...LINE}
      />
      <path d="M50-2C82-2 88 22 85 40 92 56 98 74 100 96H72C78 60 74 24 50-2Z" fill="#59646e" />
      <path
        d="M20 42C18 12 82 12 80 42 79 70 64 82 50 82S21 70 20 42Z"
        fill="#17110e"
        {...LINE}
        strokeWidth="3"
      />
      <path d="M26 36Q38 30 46 43 34 52 27 46ZM74 36Q62 30 54 43 66 52 73 46Z" fill="#ffd34d" />
      {stroke('M38 38V46M62 38V46', INK, 4)}
      <path d="M30 58Q50 72 70 58 66 78 50 78T30 58Z" fill="#fff3d2" {...LINE} strokeWidth="2.5" />
      {stroke('M40 64V75M50 66V77M60 64V75', INK, 2.2)}
    </g>
  ),
};

export const FaceArt = ({ face, size }: { face: FaceId; size: number }) => (
  <svg
    className={`face face-${face}`}
    width={size}
    height={size}
    viewBox="-10 -12 122 112"
    aria-hidden="true"
    focusable="false"
  >
    {ART[face]}
  </svg>
);
