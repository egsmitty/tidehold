import { memo } from 'react';
import { pips as pipsOf } from '../../engine/index.ts';

const PIP_GAP = 7.5;

interface NumberChipProps {
  number: number;
  /** Its hex just produced. */
  lit: boolean;
  /** The robber is standing here. */
  blocked: boolean;
}

/** A pale wooden disc. The hex's own label already speaks the number. */
export const NumberChip = memo(({ number, lit, blocked }: NumberChipProps) => {
  const pips = pipsOf(number);
  const color = number === 6 || number === 8 ? 'var(--ink-red)' : 'var(--ink-strong)';
  return (
    <g className="chip-spot" transform="translate(0 28)" aria-hidden="true">
      <g className={lit ? 'chip chip-lit' : 'chip'}>
        <ellipse cx="4" cy="11" rx="31" ry="28" fill="#0a0704" opacity="0.38" />
        <circle cy="6" r="29" fill="#7a5433" stroke="#1b110b" strokeWidth="2.5" />
        <circle r="29" fill={blocked ? '#c9ae84' : '#f3e0b9'} stroke="#1b110b" strokeWidth="2.5" />
        <circle r="25.5" fill="none" stroke="#c79f68" strokeWidth="1.6" />
        <path d="M-23-9q22 6 46-1M-25 3q26 5 50 1" fill="none" stroke="#dfc394" strokeWidth="1.5" />
        <text className="chip-number" y="7" fill={color}>
          {number}
        </text>
        {Array.from({ length: pips }, (_, i) => (
          <circle key={i} cx={(i - (pips - 1) / 2) * PIP_GAP} cy="16" r="2.7" fill={color} />
        ))}
      </g>
    </g>
  );
});

/** Marks a tile that still needs a number, while a board is being edited. */
export const MissingNumber = () => (
  <circle className="chip-missing" cy="28" r="27" aria-hidden="true" />
);
