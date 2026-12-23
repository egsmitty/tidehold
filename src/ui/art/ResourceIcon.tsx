import type { ReactNode } from 'react';
import type { Resource } from '../../engine/types.ts';
import { Icon } from './Icon.tsx';

const LINE = { stroke: '#21150d', strokeWidth: 1.6, strokeLinejoin: 'round' } as const;

const log = (x: number, y: number) => (
  <g key={`${x},${y}`}>
    <path d={`M${x} ${y - 5.5}h11a5.5 5.5 0 0 1 0 11h-11Z`} fill="#8a5a33" {...LINE} />
    <path d={`M${x + 5} ${y - 2}h8M${x + 6} ${y + 2}h6`} stroke="#5f3a1e" strokeWidth="1.2" />
    <circle cx={x} cy={y} r="5.5" fill="#e9c58c" {...LINE} />
    <circle cx={x} cy={y} r="2.6" fill="none" stroke="#a87540" strokeWidth="1.3" />
  </g>
);

const brick = (x: number, y: number) => (
  <g key={`${x},${y}`}>
    <path d={`M${x} ${y}l4-3.5h11l-4 3.5Z`} fill="#f09a6c" {...LINE} />
    <path d={`M${x + 11} ${y}l4-3.5v6l-4 3.5Z`} fill="#8f3d22" {...LINE} />
    <path d={`M${x} ${y}h11v6h-11Z`} fill="#cf6238" {...LINE} />
  </g>
);

/** One pair of kernels on the ear, `y` from the top. */
const kernels = (y: number) => (
  <path
    key={y}
    d={`M16 ${y + 6}c-6 0-7.5-3-7.5-6.5 4 0 7.5 2 7.5 6.5 0-4.5 3.5-6.5 7.5-6.5 0 3.5-1.5 6.5-7.5 6.5Z`}
    fill="#f2bd3e"
    {...LINE}
  />
);

const ART: Record<Resource, ReactNode> = {
  wood: [log(13, 9), log(7, 21), log(19, 21)],
  brick: [brick(2, 22), brick(14.5, 22), brick(8, 12.5)],
  sheep: (
    <>
      <path d="M11 22v7M15 23v6M21 22v7" stroke="#21150d" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M9 10c1-4 6-5 8-2.5C19 4.5 24 5 25 8.5c4 .5 5 5 2.5 7.5 1.5 4-2 7.5-5.5 6.5-2 2.5-6 2.5-7.5.5-3 2-7 .5-7-3-4-1.5-3.5-8 1.5-10Z"
        fill="#fbf3e2"
        {...LINE}
      />
      <path
        d="M27 17c.5 3-2 6-5 5.5-2 2.5-6 2.5-7.5.5-2 1.5-4.5 1-6-.5 5 .5 7-1.5 9-2 4 1 8-.5 9.5-3.5Z"
        fill="#cfc0a2"
      />
      <path d="M4.5 11.5 10 9l3 2.5c1 5-1 9-4.5 9-3 0-5-4.5-4-9Z" fill="#4a3a30" {...LINE} />
      <path
        d="M5 11 1.5 13.5M12.5 11l3 2.5"
        stroke="#21150d"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path d="M7 14.5v.5M10.5 14.5v.5" stroke="#fbf3e2" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  wheat: (
    <>
      <path d="M16 31V14" stroke="#21150d" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M16 30.5V14" stroke="#c98f22" strokeWidth="2" strokeLinecap="round" />
      {[19, 13.5, 8].map(kernels)}
      <path d="M16 11c-3-3-3-7 0-10 3 3 3 7 0 10Z" fill="#ffdb74" {...LINE} />
    </>
  ),
  rock: (
    <>
      <path d="M2.5 25 5 14l8-9 9 1.5 7 9.5.5 9-7 4H8Z" fill="#8c99a5" {...LINE} />
      <path d="M5 14l8-9 3 8-5 4Z" fill="#dbe4ea" />
      <path d="M13 5l9 1.5 7 9.5-7 1-6-4Z" fill="#b3bfc9" />
      <path d="M22 17l7-1 .5 9-7 4-3-5Z" fill="#59656f" />
      <path d="M11 17l5-4 6 4-2.5 7L8 29l-5.5-4Z" fill="#8c99a5" />
      <path d="M12 20.5l3-1.5 2 2.5-3 1.5Z" fill="#f0b456" />
      <path d="M2.5 25 5 14l8-9 9 1.5 7 9.5.5 9-7 4H8Z" fill="none" {...LINE} />
    </>
  ),
};

export const ResourceIcon = ({ resource, size = 28 }: { resource: Resource; size?: number }) => (
  <Icon size={size}>{ART[resource]}</Icon>
);

/** The bare drawing in a 32 by 32 box, for use inside another SVG. */
export const ResourceArt = ({ resource }: { resource: Resource }) => <>{ART[resource]}</>;
