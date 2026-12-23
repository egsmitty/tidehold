import type { CSSProperties } from 'react';
import { RESOURCES, type PlayerId } from '../../engine/types.ts';
import { Emblem, PieceIcon, ResourceIcon } from '../art/index.ts';

const COUNT = 64;
/** A fixed scatter that looks random; the same every time, so it needs no state. */
const scatter = (i: number, salt: number) => {
  const wave = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return wave - Math.floor(wave);
};

/** The box of pieces, thrown in the air for the winner. */
export const Confetti = ({ winner }: { winner: PlayerId }) => (
  <div className="confetti" aria-hidden="true">
    {Array.from({ length: COUNT }, (_, i) => (
      <span
        key={i}
        style={
          {
            left: `${(scatter(i, 1) * 100).toFixed(1)}%`,
            '--sway': `${(scatter(i, 2) * 220 - 110).toFixed(0)}px`,
            '--turn': `${(scatter(i, 3) * 900 - 450).toFixed(0)}deg`,
            '--fall': `${(2400 + scatter(i, 4) * 2200).toFixed(0)}ms`,
            '--wait': `${(scatter(i, 5) * 1500).toFixed(0)}ms`,
          } as CSSProperties
        }
      >
        {i % 4 === 0 && <Emblem player={winner} size={26} />}
        {i % 4 === 1 && <PieceIcon kind="settlement" player={winner} size={32} />}
        {i % 4 === 2 && <ResourceIcon resource={RESOURCES[i % RESOURCES.length]!} size={28} />}
        {i % 4 === 3 && <PieceIcon kind="road" player={winner} size={30} />}
      </span>
    ))}
  </div>
);
