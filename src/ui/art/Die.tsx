import './Die.css';

const L = 10;
const M = 18;
const R = 26;
/** Pip positions for each face. */
const PIPS: Record<number, [number, number][]> = {
  1: [[M, M]],
  2: [
    [L, L],
    [R, R],
  ],
  3: [
    [L, L],
    [M, M],
    [R, R],
  ],
  4: [
    [L, L],
    [R, L],
    [L, R],
    [R, R],
  ],
  5: [
    [L, L],
    [R, L],
    [M, M],
    [L, R],
    [R, R],
  ],
  6: [
    [L, L],
    [R, L],
    [L, M],
    [R, M],
    [L, R],
    [R, R],
  ],
};

interface DieProps {
  /** 1 to 6. */
  value: number;
  /** Tumbles while true. */
  rolling?: boolean;
  size?: number;
}

/** A pale wooden die. */
export const Die = ({ value, rolling = false, size = 48 }: DieProps) => (
  <svg
    className={rolling ? 'die die-rolling' : 'die'}
    width={size}
    height={size}
    viewBox="-2 -2 42 44"
    role="img"
    aria-label={rolling ? 'Die rolling' : `Die showing ${value}`}
  >
    <rect
      x="1"
      y="5"
      width="34"
      height="34"
      rx="7"
      fill="#7a5433"
      stroke="#1b110b"
      strokeWidth="2"
    />
    <rect
      x="1"
      y="1"
      width="34"
      height="34"
      rx="7"
      fill="#f0dcb4"
      stroke="#1b110b"
      strokeWidth="2"
    />
    <path d="M4 12q14 3 28-1M4 24q15-3 28 1" stroke="#dcbd8d" strokeWidth="1.3" fill="none" />
    {(PIPS[value] ?? []).map(([x, y]) => (
      <circle key={`${x},${y}`} cx={x} cy={y} r={value === 1 ? 5 : 3.6} fill="#2a1a10" />
    ))}
  </svg>
);
