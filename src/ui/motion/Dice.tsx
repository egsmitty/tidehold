import type { CSSProperties } from 'react';
import type { PlayerId } from '../../engine/types.ts';
import { Die, DieFace } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';

const SIZE = 52;

/** Any arrangement will do for the sides, as long as opposite faces add up to seven. */
const sidesFor = (value: number) => {
  const [a, b] = [1, 2, 3].filter((n) => n !== value && n !== 7 - value) as [number, number];
  return { front: value, back: 7 - value, right: a, left: 7 - a, top: b, bottom: 7 - b };
};

/** A solid die that flies in, bounces twice and comes to rest on `value`. */
const ThrownDie = ({ value, index, mine }: { value: number; index: number; mine: boolean }) => (
  <span
    className="throw"
    style={
      {
        '--from-x': `${(mine ? 330 : -190) + index * 40}px`,
        '--from-y': `${(mine ? 150 : -260) - index * 30}px`,
        '--spin-x': `${(mine ? 1 : -1) * (620 + index * 130)}deg`,
        '--spin-y': `${(mine ? -1 : 1) * (540 - index * 170)}deg`,
        '--spin-z': `${70 - index * 150}deg`,
      } as CSSProperties
    }
  >
    <span className="throw-shadow" />
    <span className="throw-hop">
      <span className="cube">
        {Object.entries(sidesFor(value)).map(([side, pips]) => (
          <span key={side} className={`cube-side cube-${side}`}>
            <DieFace value={pips} size={SIZE - 6} />
          </span>
        ))}
      </span>
    </span>
  </span>
);

export const Dice = ({
  dice,
  thrower,
  throwId,
}: {
  dice: readonly [number, number];
  /** Set while the dice are in the air. */
  thrower: PlayerId | null;
  throwId: number;
}) => (
  <div className="dice">
    {thrower === null ? (
      <>
        <Die value={dice[0]} size={SIZE} />
        <Die value={dice[1]} size={SIZE} />
        <b key={throwId} aria-label={`Total ${dice[0] + dice[1]}`}>
          {dice[0] + dice[1]}
        </b>
      </>
    ) : (
      <div key={throwId} className="throws" role="img" aria-label="Dice rolling">
        <ThrownDie value={dice[0]} index={0} mine={thrower === HUMAN} />
        <ThrownDie value={dice[1]} index={1} mine={thrower === HUMAN} />
      </div>
    )}
  </div>
);
