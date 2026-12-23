import type { ReactNode } from 'react';
import type { Terrain } from '../../engine/types.ts';
import { artRandom } from './random.ts';

/**
 * Painted terrain, in board units around a hex's center. Each kind has its own silhouettes, so it
 * can be recognized without color. The number chip covers the area around (0, 28), so the main
 * shapes stay above or beside it. `random` makes every hex a little different, always the same way.
 */
type Random = () => number;
type Spot = { x: number; y: number };

export interface TerrainColors {
  ground: string;
  rim: string;
  side: string;
}

export const TERRAIN_COLORS: Record<Terrain, TerrainColors> = {
  forest: { ground: '#74994f', rim: '#28502f', side: '#16301c' },
  hills: { ground: '#c9855a', rim: '#8f4527', side: '#552413' },
  pasture: { ground: '#a4c767', rim: '#6d9540', side: '#3f5a22' },
  fields: { ground: '#dba53a', rim: '#a8741d', side: '#64420f' },
  mountains: { ground: '#8b9793', rim: '#59676b', side: '#323c40' },
  desert: { ground: '#e6cc93', rim: '#b8935a', side: '#735631' },
};

const between = (random: Random, low: number, high: number) => low + random() * (high - low);
const n = (value: number) => value.toFixed(1);

const FOREST_ROWS: { y: number; xs: number[]; size: number }[] = [
  { y: -42, xs: [-26, 2, 30], size: 1 },
  { y: -14, xs: [-62, -34, -4, 26, 58], size: 1.15 },
  { y: 20, xs: [-68, 66], size: 1.2 },
  { y: 54, xs: [-58, 60], size: 1.15 },
  { y: 86, xs: [-22, 20], size: 0.75 },
];
/** Body, shaded side, lit edge. */
const PINES = [
  ['#2c6e42', '#184a2c', '#5a9c5c'],
  ['#3a8048', '#205532', '#74b264'],
  ['#24603f', '#133f29', '#4c8d5c'],
];

const Forest = ({ random }: { random: Random }) => {
  const trees = FOREST_ROWS.flatMap(({ y, xs, size }) =>
    xs.map((x) => ({
      x: x + between(random, -5, 5),
      y: y + between(random, -5, 5),
      size: size * between(random, 0.86, 1.14),
      tone: PINES[Math.floor(random() * PINES.length)]!,
    })),
  ).sort((a, b) => a.y - b.y);
  return (
    <>
      <path d="M-90-20Q-40-50 10-28T90-40V20Q30 0-20 14T-90 20Z" fill="#86aa5c" />
      <path d="M-90 50Q-30 30 20 50T90 40V100H-90Z" fill="#5f8a49" />
      {trees.map(({ x, y, size, tone }) => (
        <g key={`${x},${y}`} transform={`translate(${n(x)} ${n(y)}) scale(${size.toFixed(2)})`}>
          <path d="M-14 3Q6-5 27 6 8 12-14 3Z" fill="#234a2b" opacity="0.6" />
          <path d="M-3-4H4V6H-3Z" fill="#4b2f1b" />
          <path
            d="M0-52 10-34 6-35 14-18 8-19 19-1Q0 6-19-1L-8-19-14-18-6-35-10-34Z"
            fill={tone[0]}
            stroke="#10301e"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M0-52 10-34 6-35 14-18 8-19 19-1Q10 3 3 2L6-17 0-19 3-34Z" fill={tone[1]} />
          <path
            d="M-2-46-8-35M-7-31-12-20M-9-15-16-3"
            stroke={tone[2]}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
      ))}
    </>
  );
};

/** A flat-topped hill cut into steps, like a worked brick pit. */
const Terrace = ({ x, y, width, steps }: Spot & { width: number; steps: number }) => (
  <g transform={`translate(${n(x)} ${n(y)})`}>
    {Array.from({ length: steps }, (_, i) => {
      const w = width * (1 - i * 0.23);
      const r = w * 0.27;
      const base = -i * 15;
      const top = base - 13;
      const lean = i * -2;
      return (
        <g key={i} transform={`translate(${lean} 0)`}>
          <path
            d={`M${n(-w)} ${top}V${base}A${n(w)} ${n(r)} 0 0 0 ${n(w)} ${base}V${top}Z`}
            fill="#a94f2b"
          />
          <path
            d={`M${n(w * 0.25)} ${n(top + r)}V${n(base + r * 0.96)}Q${n(w * 0.9)} ${n(base + r * 0.7)} ${n(w)} ${base}V${top}Z`}
            fill="#7d351d"
          />
          <path
            d={`M${n(-w)} ${base - 6}A${n(w)} ${n(r)} 0 0 0 ${n(w)} ${base - 6}`}
            fill="none"
            stroke="#e29a68"
            strokeWidth="2"
          />
          <ellipse cy={top} rx={n(w)} ry={n(r)} fill={i === steps - 1 ? '#efb184' : '#d98a58'} />
        </g>
      );
    })}
  </g>
);

const BrickStack = ({ x, y }: Spot) => (
  <g transform={`translate(${n(x)} ${n(y)})`} stroke="#5e2512" strokeWidth="1.6">
    <path d="M-17-16-10-22H18L12-16Z" fill="#f0a173" />
    <path d="M12-16 18-22V-2L12 4Z" fill="#7d351d" />
    <path d="M-17-16H12V4H-17Z" fill="#c95c35" />
    <path d="M-17-9.300H12M-17-2.700H12M-3-16V-9.300M-10-9.300V-2.700M4-9.300V-2.700M-3-2.700V4" />
  </g>
);

const Hills = ({ random }: { random: Random }) => {
  const flip = random() < 0.5 ? -1 : 1;
  const shift = () => between(random, -5, 5);
  return (
    <>
      <path d="M-90-30Q-30-62 20-40T90-44V100H-90Z" fill="#bd7348" />
      <path d="M-90 40Q-30 24 20 46T90 36V100H-90Z" fill="#a85f38" />
      <Terrace x={-40 * flip + shift()} y={-30 + shift()} width={34} steps={2} />
      <Terrace x={22 * flip + shift()} y={-8 + shift()} width={46} steps={4} />
      <Terrace x={-62 * flip + shift()} y={18 + shift()} width={30} steps={2} />
      <BrickStack x={56 * flip} y={46 + shift()} />
      <Terrace x={-50 * flip + shift()} y={62} width={24} steps={1} />
      <path
        d={`M-14 80q-3-8-7-9M-14 80q0-9 1-12M-14 80q3-7 8-8M${22 + shift()} 78q-3-8-7-9M22 78q0-9 1-12M22 78q3-7 8-8`}
        fill="none"
        stroke="#6d7a35"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  );
};

const Sheep = ({ x, y, flip, size }: Spot & { flip: boolean; size: number }) => (
  <g transform={`translate(${n(x)} ${n(y)}) scale(${flip ? -size : size} ${size})`}>
    <ellipse cx="3" cy="11" rx="19" ry="5" fill="#4f7330" opacity="0.6" />
    <path d="M-8 4v8M-2 5v8M6 5v8M11 4v7" stroke="#33251b" strokeWidth="3.2" />
    <path
      d="M-12-8C-10-15-3-16 0-12 4-17 11-15 12-9 18-9 19-1 14 1 14 7 6 9 3 6-1 10-8 8-9 4-16 3-17-5-12-8Z"
      fill="#fdf7ea"
      stroke="#6d5f4a"
      strokeWidth="1.5"
    />
    <path d="M14 1C14 7 6 9 3 6-1 10-8 8-9 4-4 5 2 3 5 2S14 0 16-3Z" fill="#cdbf9f" />
    <path d="M-13-9C-19-11-23-6-22-1S-14 3-12-2Z" fill="#3b2c22" />
    <path d="M-15-9-10-5" stroke="#3b2c22" strokeWidth="3.5" strokeLinecap="round" />
  </g>
);

const FLOCK: Spot[] = [
  { x: -30, y: -42 },
  { x: 32, y: -30 },
  { x: -56, y: 14 },
  { x: 58, y: 34 },
];

const Pasture = ({ random }: { random: Random }) => {
  const tufts = Array.from({ length: 13 }, () => {
    const x = between(random, -80, 80);
    const y = between(random, -62, 84);
    return `M${n(x)} ${n(y)}l-4-7M${n(x)} ${n(y)}v-9M${n(x)} ${n(y)}l4-7`;
  });
  const dip = between(random, -10, 10);
  return (
    <>
      <path d={`M-90 ${-40 + dip}Q-40-74 6-46T90-52V100H-90Z`} fill="#8fb953" />
      <path d={`M-90-4Q-30 ${-30 - dip} 20-4T90-18V100H-90Z`} fill="#a9cd6a" />
      <path d={`M-90 50Q-40 ${34 + dip} 10 54T90 44V100H-90Z`} fill="#8cb751" />
      <path d={tufts.join('')} stroke="#5d8636" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M-88-8Q-60-22-30-22M30-10Q60-12 88-22M-84-20V-2M-62-28V-10M-40-32V-14M40-22V-2M62-26V-6M82-32V-12"
        fill="none"
        stroke="#7a5a38"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {FLOCK.map(({ x, y }, i) => (
        <Sheep
          key={i}
          x={x + between(random, -7, 7)}
          y={y + between(random, -5, 5)}
          flip={random() < 0.5}
          size={between(random, 0.92, 1.12)}
        />
      ))}
    </>
  );
};

const ROW_GAP = 31;

/** Standing wheat in ploughed rows, each row a hedge of ears above a strip of dark soil. */
const Fields = ({ random }: { random: Random }) => {
  const tilt = between(random, 5, 10) * (random() < 0.5 ? -1 : 1);
  const rows = Array.from({ length: 7 }, (_, i) => -80 + i * ROW_GAP);
  return (
    <g transform={`rotate(${n(tilt)})`}>
      {rows.map((y, row) => {
        const stalks = Array.from({ length: 16 }, (_, i) => ({
          x: -101 + i * 13.5 + (row % 2) * 6.5 + between(random, -1, 1),
          top: y - between(random, 13, 18),
          lean: between(random, -1, 4),
        }));
        const each = (draw: (x: number, top: number) => string) =>
          stalks.map(({ x, top, lean }) => draw(x + lean, top)).join('');
        return (
          <g key={y}>
            <path d={`M-115 ${y + 2}H115V${y + 12}H-115Z`} fill="#7d4d1c" />
            <path d={`M-115 ${y - 11}H115V${y + 4}H-115Z`} fill="#c58a26" />
            <path
              d={stalks
                .map((s) => `M${n(s.x)} ${y + 5}L${n(s.x + s.lean)} ${n(s.top + 4)}`)
                .join('')}
              stroke="#8a5a14"
              strokeWidth="2.4"
            />
            <path
              d={each((x, top) => `M${n(x)} ${n(top + 10)}q-10-9 0-24q10 15 0 24Z`)}
              fill="#f7d061"
              stroke="#8f5f14"
              strokeWidth="1.8"
            />
            <path
              d={each((x, top) => `M${n(x)} ${n(top + 8)}v-15m-3.5 5 3.5 4 3.5-4m-7 6 3.5 4 3.5-4`)}
              fill="none"
              stroke="#b87d1e"
              strokeWidth="1.5"
            />
          </g>
        );
      })}
    </g>
  );
};

const Peak = ({
  x,
  y,
  width,
  height,
  bend,
}: Spot & Record<'width' | 'height' | 'bend', number>) => {
  const snow = height * 0.44;
  const slope = width / height;
  const ridge = (down: number) => bend * (down / height);
  return (
    <g transform={`translate(${n(x)} ${n(y)})`} strokeLinejoin="round">
      <path d={`M${-width} 0L0 ${-height}L${width} 0Z`} fill="#a9b5b8" />
      <path
        d={`M0 ${-height}L${width} 0H${n(bend)}L${n(bend * 0.2)} ${n(-height * 0.42)}L${n(bend * 0.75)} ${n(-height * 0.6)}Z`}
        fill="#566369"
      />
      <path
        d={`M0 ${-height}L${n(-snow * slope)} ${n(snow - height)}L${n(-snow * slope * 0.55)} ${n(snow * 0.78 - height)}L${n(-snow * slope * 0.2)} ${n(snow * 1.25 - height)}L${n(ridge(snow) + 2)} ${n(snow * 0.85 - height)}L${n(snow * slope * 0.55)} ${n(snow * 1.2 - height)}L${n(snow * slope)} ${n(snow - height)}Z`}
        fill="#fbfdfb"
      />
      <path
        d={`M0 ${-height}L${n(ridge(snow) + 2)} ${n(snow * 0.85 - height)}L${n(snow * slope * 0.55)} ${n(snow * 1.2 - height)}L${n(snow * slope)} ${n(snow - height)}Z`}
        fill="#bfced6"
      />
      <path
        d={`M${-width} 0L0 ${-height}L${width} 0`}
        fill="none"
        stroke="#38454a"
        strokeWidth="2.2"
      />
    </g>
  );
};

const Mountains = ({ random }: { random: Random }) => {
  const flip = random() < 0.5 ? -1 : 1;
  const grow = () => between(random, 0.92, 1.1);
  const peak = (x: number, y: number, width: number, height: number) => (
    <Peak
      x={x * flip + between(random, -4, 4)}
      y={y}
      width={Math.round(width * grow())}
      height={Math.round(height * grow())}
      bend={between(random, 2, 12)}
    />
  );
  return (
    <>
      <path d="M-90-14Q-30-34 20-18T90-24V100H-90Z" fill="#77857f" />
      {peak(-48, -4, 42, 58)}
      {peak(48, 2, 44, 64)}
      {peak(2, 22, 54, 100)}
      {peak(-66, 50, 36, 52)}
      {peak(64, 56, 36, 50)}
      {/* Scree hides the feet of the peaks, so they seem to rise out of the ground. */}
      <path
        d="M-90 44-70 38-56 45-40 24-22 14 0 20 22 12 40 26 52 48 72 44 90 50V100H-90Z"
        fill="#6c7b77"
      />
      <path d="M-90 62-60 54-34 66 0 60 36 68 62 58 90 66V100H-90Z" fill="#56645f" />
      <path
        d="M-56 74l7-12 13 1 7 11-5 7H-51ZM28 80l6-13 14-1 7 12-6 8H34ZM-9 88l5-9 11 1 4 9Z"
        fill="#a9b6b6"
        stroke="#38454a"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </>
  );
};

/** Dunes with wind ripples, and the ribs of a boat the sand has swallowed. */
const Desert = ({ random }: { random: Random }) => {
  const flip = random() < 0.5 ? -1 : 1;
  return (
    <g transform={`scale(${flip} 1)`}>
      <path d="M-90-36Q-50-74-6-44 30-68 90-40V10H-90Z" fill="#f0dbaa" />
      <path d="M-6-44Q24-34 20-4L90 2V-40Q30-68-6-44Z" fill="#cba56b" />
      <path d="M-90 4Q-30-34 24-2 56-14 90 4V60H-90Z" fill="#ecd29a" />
      <path d="M24-2Q46 14 40 44L90 52V4Q56-14 24-2Z" fill="#c39a5f" />
      <path d="M-90 52Q-40 26 6 48T90 42V100H-90Z" fill="#f0dbaa" />
      <path
        d="M-76-34q14-10 28-8t26 4M-70-20q16-8 30-6t30 2M-78 16q16-10 32-8t32 8M-74 30q18-8 34-4t36 8M-50 64q16-8 30-4t28 4 30-2M-36 78q14-6 26-2t26 2 22-2M52 18q12-2 26 2M50 32q12 0 26 4M28-30q16-6 34-2M30-16q14-4 40 0"
        fill="none"
        stroke="#a87f47"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <g fill="none" strokeLinecap="round">
        <path d="M-46 20Q-10 30 36 12" stroke="#8d6638" strokeWidth="8" opacity="0.45" />
        <path
          d="M-34 18Q-44-6-30-18M-18 21Q-28-10-12-24M0 21Q-8-12 8-26M18 18Q12-10 26-20"
          stroke="#3f291a"
          strokeWidth="7"
        />
        <path
          d="M-34 18Q-44-6-30-18M-18 21Q-28-10-12-24M0 21Q-8-12 8-26M18 18Q12-10 26-20"
          stroke="#8a6340"
          strokeWidth="3.5"
        />
        <path d="M-44 17Q-10 28 34 11" stroke="#3f291a" strokeWidth="7" />
        <path d="M-44 16Q-10 27 34 10" stroke="#a67c52" strokeWidth="3" />
      </g>
    </g>
  );
};

const ART: Record<Terrain, (props: { random: Random }) => ReactNode> = {
  forest: Forest,
  hills: Hills,
  pasture: Pasture,
  fields: Fields,
  mountains: Mountains,
  desert: Desert,
};

export const TerrainArt = ({ terrain, seed }: { terrain: Terrain; seed: number }) => {
  const Art = ART[terrain];
  return <Art random={artRandom(seed)} />;
};
