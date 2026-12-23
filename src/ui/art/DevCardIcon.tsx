import type { ReactNode } from 'react';
import type { DevCard } from '../../engine/types.ts';
import { Icon } from './Icon.tsx';

const LINE = { stroke: '#21150d', strokeWidth: 1.6, strokeLinejoin: 'round' } as const;

const ART: Record<DevCard, ReactNode> = {
  // A plumed helmet
  knight: (
    <>
      <path d="M15 8C13 2 20-1 27 3c4 3 4 9 2 14-2-5-5-8-11-9Z" fill="#cf4630" {...LINE} />
      <path d="M5 18C5 10 10 7 16 7s10 4 10 11v11H18v-7H12v7H5Z" fill="#a9b6c0" {...LINE} />
      <path d="M21 8.5c3 2 5 5 5 9.5v11h-4Z" fill="#6c7984" />
      <path d="M8 18.5h13" stroke="#21150d" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M9 12c1.5-2 3-2.5 5-2.5" stroke="#eef4f7" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  // A lighthouse
  victoryPoint: (
    <>
      <path d="M13 9 1 4v10ZM19 9l12-5v10Z" fill="#ffe08a" opacity="0.75" />
      <path d="M12 13h8l3 16H9Z" fill="#f4ead2" {...LINE} />
      <path d="M11.3 17h9.4l.8 4.5H10.5ZM9.7 25.5h12.6L23 29H9Z" fill="#cf4630" />
      <path d="M12.5 6h7v7h-7Z" fill="#f6c453" {...LINE} />
      <path d="M11 6.5 16 1.5l5 5Z" fill="#cf4630" {...LINE} />
      <path d="M10 13h12" stroke="#21150d" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  // A mallet over laid planks
  roadBuilder: (
    <>
      <path d="M3 23 24 14l5 5L8 30Z" fill="#a87540" {...LINE} />
      <path d="m10 20 5 6.5M17 17l5 5.5" stroke="#21150d" strokeWidth="1.6" />
      <path d="M12 12 22 22" stroke="#21150d" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M12 12 22 22" stroke="#e9c58c" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M3 11 13 2l6 6L9 17Z" fill="#bd9468" {...LINE} />
      <path d="M9 17l10-9-2-2L7 15Z" fill="#7a5433" />
    </>
  ),
  // A full basket
  harvest: (
    <>
      <path d="M6 15C6 1 26 1 26 15" fill="none" stroke="#21150d" strokeWidth="4.5" />
      <path d="M6 15C6 1 26 1 26 15" fill="none" stroke="#bd9468" strokeWidth="2" />
      <circle cx="10.5" cy="13.5" r="4.5" fill="#cf4630" {...LINE} />
      <circle cx="21.5" cy="13.5" r="4.5" fill="#7fb04f" {...LINE} />
      <circle cx="16" cy="11.5" r="4.8" fill="#f2bd3e" {...LINE} />
      <path d="M3 15.5h26L26 29H6Z" fill="#bd9468" {...LINE} />
      <path
        d="M5 20h22M6 24.5h20M11 16l1 13M21 16l-1 13M16 16v13"
        stroke="#7a5433"
        strokeWidth="1.5"
      />
    </>
  ),
  // An open strongbox
  monopoly: (
    <>
      <path d="M4 14 7 3h18l3 11Z" fill="#7a5433" {...LINE} />
      <path d="M6 15c1-5 4-3 5-6 2 2 4-2 6-1 2-1 4 2 5 1 2 2 3 2 4 6Z" fill="#f6c453" {...LINE} />
      <path d="M3 15h26v14H3Z" fill="#a87540" {...LINE} />
      <path d="M3 22h26M8 15v14M24 15v14" stroke="#5f3a1e" strokeWidth="1.8" />
      <path d="M13 13.5h6V22l-3 2.5L13 22Z" fill="#f6c453" {...LINE} />
      <path d="M16 16.5v3" stroke="#21150d" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
};

export const DevCardIcon = ({ card, size = 32 }: { card: DevCard; size?: number }) => (
  <Icon size={size}>{ART[card]}</Icon>
);
