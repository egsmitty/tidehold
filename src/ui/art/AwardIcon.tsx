import { Icon } from './Icon.tsx';

const LINE = { stroke: '#21150d', strokeWidth: 1.6, strokeLinejoin: 'round' } as const;

interface AwardIconProps {
  award: 'longestRoad' | 'largestArmy';
  size?: number;
}

/** Longest Road: a plank road winding to a flag. Largest Army: a shield over crossed spears. */
export const AwardIcon = ({ award, size = 32 }: AwardIconProps) => (
  <Icon size={size}>
    {award === 'longestRoad' ? (
      <>
        <path d="M22 13V2" stroke="#21150d" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M22 2l8 3-8 4Z" fill="#cf4630" {...LINE} />
        <path
          d="M5 30C3 21 27 25 25 18S9 19 11 11"
          fill="none"
          stroke="#21150d"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
        <path
          d="M5 30C3 21 27 25 25 18S9 19 11 11"
          fill="none"
          stroke="#e6ae42"
          strokeWidth="5.5"
          strokeLinecap="round"
        />
        <path
          d="M5 30C3 21 27 25 25 18S9 19 11 11"
          fill="none"
          stroke="#7a5433"
          strokeWidth="5.5"
          strokeDasharray="1.3 3.2"
        />
      </>
    ) : (
      <>
        <path d="M4 29 27 4M28 29 5 4" stroke="#21150d" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M4 29 27 4M28 29 5 4" stroke="#bd9468" strokeWidth="2" strokeLinecap="round" />
        <path d="M2 1l7 2-4 4.5ZM30 1l-7 2 4 4.5Z" fill="#dbe4ea" {...LINE} />
        <path
          d="M7 9c4 0 7-1 9-3 2 2 5 3 9 3 0 9-2 15-9 19C9 24 7 18 7 9Z"
          fill="#e6ae42"
          {...LINE}
        />
        <path d="M16 6c2 2 5 3 9 3 0 9-2 15-9 19Z" fill="#a8721f" />
        <path d="M16 11v12M11 15.5h10" stroke="#21150d" strokeWidth="2.5" strokeLinecap="round" />
      </>
    )}
  </Icon>
);
