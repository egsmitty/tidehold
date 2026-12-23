import { Icon } from './Icon.tsx';

const LINE = { stroke: '#21150d', strokeWidth: 1.6, strokeLinejoin: 'round' } as const;

/** Three road pieces end to end. */
const ROAD_CORNERS = ['5 23', '12 9', '20 23', '27 9'];
const ROAD_EDGES = [
  ['#21150d', 11.5],
  ['#f0bb4e', 8.6],
] as const;

interface AwardIconProps {
  award: 'longestRoad' | 'largestArmy';
  size?: number;
}

/** Longest Road: three road pieces in a zigzag, edged with brass. Largest Army: a shield over crossed spears. */
export const AwardIcon = ({ award, size = 32 }: AwardIconProps) => (
  <Icon size={size}>
    {award === 'longestRoad' ? (
      <>
        {ROAD_EDGES.map(([color, width]) => (
          <path
            key={color}
            d={`M${ROAD_CORNERS.join('L')}`}
            fill="none"
            stroke={color}
            strokeWidth={width}
            strokeLinecap="square"
            strokeLinejoin="round"
          />
        ))}
        {ROAD_CORNERS.slice(1).map((end, i) => (
          <path
            key={end}
            d={`M${ROAD_CORNERS[i]}L${end}`}
            stroke="#5a3418"
            strokeWidth="4.6"
            pathLength="10"
            strokeDasharray="7.6 10"
            strokeDashoffset="-1.2"
          />
        ))}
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
