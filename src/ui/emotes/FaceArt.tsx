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

/** One horn, curled beside the head. The other is its mirror image. */
const HORN = 'M31 25C17 9-1 20 1 41 3 58 21 58 22 45 22 36 11 35 10 43';

/**
 * A ram, seen from the front. The horns, the long pale face and the pink nose matter: without them
 * white curls around a face look like a person's hair.
 */
const Sheep = ({ skin = '#f3e0c4', children }: { skin?: string; children: ReactNode }) => (
  <g>
    <path d={WOOL} fill="#fffaf0" {...LINE} />
    {['', 'translate(100 0) scale(-1 1)'].map((side) => (
      <g key={side} transform={side}>
        <path d="M27 54C14 52 4 60 2 71 13 76 26 71 31 62Z" fill={skin} {...LINE} />
        <path d="M23 60C16 60 11 64 9 69 15 70 21 68 25 64Z" fill="#f2a0a0" />
      </g>
    ))}
    <path
      d="M50 22C68 22 77 32 76 47 75 60 70 66 69 78 67 90 60 96 50 96S33 90 31 78C30 66 25 60 24 47 23 32 32 22 50 22Z"
      fill={skin}
      {...LINE}
    />
    {['', 'translate(100 0) scale(-1 1)'].map((side) => (
      <g key={side} transform={side} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={HORN} stroke={INK} strokeWidth="17" />
        <path d={HORN} stroke="#c98f3c" strokeWidth="9" />
        <path d="M22 17 19 22M6 24 11 27M0 39H6M8 53 11 48" stroke="#7c5118" strokeWidth="2.6" />
      </g>
    ))}
    <path
      d="M32 27C28 17 36 9 42 13 45 5 56 5 58 13 65 9 72 18 68 27 62 33 56 27 50 32 44 27 38 33 32 27Z"
      fill="#fffaf0"
      {...LINE}
    />
    <path d="M44 60H56C57 65 53 67 50 67S43 65 44 60Z" fill="#f0788a" {...LINE} strokeWidth="2.5" />
    {children}
  </g>
);

const White = ({ x, y = 48, r = 9.5 }: { x: number; y?: number; r?: number }) => (
  <circle cx={x} cy={y} r={r} fill="#fff" {...LINE} strokeWidth="3" />
);
const Dot = ({ x, y = 49, r = 4 }: { x: number; y?: number; r?: number }) => (
  <circle cx={x} cy={y} r={r} fill={INK} />
);
const stroke = (d: string, color = INK, width = 5) => (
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
      <path d="M35 71H65C64 86 58 92 50 92S36 86 35 71Z" fill="#8c1c1c" {...LINE} strokeWidth="3" />
      <path d="M37 72H63L62 77H38Z" fill="#fff" />
      <path d="M41 87C45 81 55 81 59 87 55 91 45 91 41 87Z" fill="#f0788a" />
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
      {stroke('M39 75Q50 87 61 75')}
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
      {stroke('M40 77Q54 86 62 73')}
    </Sheep>
  ),
  wow: (
    <Sheep>
      <White x={35} r={12} />
      <White x={65} r={12} />
      <Dot x={35} y={48} r={3.2} />
      <Dot x={65} y={48} r={3.2} />
      <ellipse cx="50" cy="81" rx="7.5" ry="9" fill="#8c1c1c" {...LINE} strokeWidth="3" />
      {stroke('M29 33 37 30M71 33 63 30', INK, 4)}
    </Sheep>
  ),
  cry: (
    <Sheep>
      {stroke('M27 47Q35 55 44 47M56 47Q65 55 73 47')}
      {stroke('M28 40 41 36M72 40 59 36', INK, 4)}
      <path
        d="M29 54C24 66 23 80 27 95H39C36 80 37 66 40 55ZM71 54C76 66 77 80 73 95H61C64 80 63 66 60 55Z"
        fill="#6fc3ef"
        {...LINE}
        strokeWidth="2.5"
      />
      <path
        d="M42 87Q50 71 58 87Z"
        fill="#8c1c1c"
        stroke={INK}
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </Sheep>
  ),
  angry: (
    <Sheep skin="#f0705a">
      <path
        d="M24 44 45 52C44 62 28 64 26 54ZM76 44 55 52C56 62 72 64 74 54Z"
        fill="#fff"
        {...LINE}
        strokeWidth="3"
      />
      <Dot x={37} y={54} />
      <Dot x={63} y={54} />
      {stroke('M23 39 46 49M77 39 54 49', INK, 6)}
      <path d="M36 85Q50 69 64 85L62 90H38Z" fill="#fff" {...LINE} strokeWidth="3" />
      {stroke('M44 78V89M50 77V89M56 78V89', INK, 2.5)}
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
      <ellipse cx="50" cy="81" rx="10" ry="8.5" fill="#8c1c1c" {...LINE} strokeWidth="3" />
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
