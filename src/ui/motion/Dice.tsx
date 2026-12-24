import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Die, DieFace } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { READ_MS, RETURN_MS, TUMBLE_MS } from './scene.ts';
import type { Fling } from './LooseDice.tsx';
import type { Toss } from './stage.ts';

type Pair = readonly [number, number];

/** Two dice lying still, with their total. Everything is sized from the font size: 1em a die. */
export const DicePair = ({
  dice,
  hidden = false,
  seven = false,
  anchor,
}: {
  dice: Pair;
  /** Keeps the room, for dice that are still on their way. */
  hidden?: boolean;
  /** Draws a 7 in red, for a roll that wakes the robber. */
  seven?: boolean;
  anchor?: string;
}) => (
  <div className="dice-pair" data-anchor={anchor} data-hidden={hidden}>
    <Die value={dice[0]} />
    <Die value={dice[1]} />
    <b data-seven={seven && dice[0] + dice[1] === 7} aria-label={`Total ${dice[0] + dice[1]}`}>
      {dice[0] + dice[1]}
    </b>
  </div>
);

/** Any arrangement will do for the sides, as long as opposite faces add up to seven. */
const sidesFor = (value: number) => {
  const [a, b] = [1, 2, 3].filter((n) => n !== value && n !== 7 - value) as [number, number];
  return { front: value, back: 7 - value, right: a, left: 7 - a, top: b, bottom: 7 - b };
};

/** A solid die with `value` in front. */
export const Cube = ({ value }: { value: number }) => (
  <span className="cube">
    {Object.entries(sidesFor(value)).map(([side, pips]) => (
      <span key={side} className={`cube-side cube-${side}`}>
        <DieFace value={pips} size={48} />
      </span>
    ))}
  </span>
);

const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));

/**
 * The way of a die that was thrown by hand. A fast one shoots past the middle and comes back, and
 * it turns the way it flies.
 */
const flungPath = ({ x, y, vx, vy }: Fling, index: number): Record<string, string> => {
  const speed = Math.min(Math.hypot(vx, vy) / 1500, 1);
  const side = index === 0 ? 0.6 : -0.5;
  // Without a direction of its own, it turns towards the middle.
  const [toX, toY] = speed > 0.1 ? [vx, vy] : [-x, -y];
  const turns = 420 + 660 * speed + index * 120;
  return {
    '--from-x': `calc(${x.toFixed(0)}px + ${side}em)`,
    '--from-y': `${y.toFixed(0)}px`,
    '--past-x': `${clamp((vx / 1500) * 1.5, 1.8).toFixed(2)}em`,
    '--past-y': `${clamp((vy / 1500) * 0.9, 0.8).toFixed(2)}em`,
    '--spin-x': `${(toY > 0 ? 1 : -1) * turns}deg`,
    '--spin-y': `${(toX > 0 ? -1 : 1) * (turns - 150)}deg`,
    '--spin-z': `${70 - index * 150}deg`,
  };
};

/** A solid die that flies in, bounces twice and comes to rest on `value`. */
const ThrownDie = ({
  value,
  index,
  mine,
  fling,
}: {
  value: number;
  index: number;
  mine: boolean;
  fling: Fling | null;
}) => (
  <span
    className={fling ? 'throw is-flung' : 'throw'}
    style={
      (fling
        ? flungPath(fling, index)
        : {
            '--from-x': `${(mine ? 1.6 : -4.4) + index * 0.8}em`,
            '--from-y': `${(mine ? 3.6 : -2.4) - index * 0.6}em`,
            '--spin-x': `${(mine ? 1 : -1) * (620 + index * 130)}deg`,
            '--spin-y': `${(mine ? -1 : 1) * (540 - index * 170)}deg`,
            '--spin-z': `${70 - index * 150}deg`,
          }) as CSSProperties
    }
  >
    <span className="throw-shadow" />
    <span className="throw-hop">
      <Cube value={value} />
    </span>
  </span>
);

/**
 * A throw across the middle of whatever box it is put in: the dice tumble, lie there large enough
 * to read, then shrink onto the resting pair marked data-anchor={target}. The owner removes it
 * when its time is up. Without motion the result just lies there.
 */
export const ThrownDice = ({
  toss: { player, dice },
  target,
  pace,
  still,
  seven = false,
  fling = null,
}: {
  toss: Toss;
  target: string;
  pace: number;
  still: boolean;
  /** Turns a total of 7 red, for a roll that wakes the robber. */
  seven?: boolean;
  /** How they left the player's hand. */
  fling?: Fling | null;
}) => {
  const group = useRef<HTMLDivElement>(null);
  // A throw keeps the speed it set off with, because the stage has already set its timers.
  const [speed] = useState(pace);

  useEffect(() => {
    const rest = document.querySelector(`[data-anchor="${target}"]`)?.getBoundingClientRect();
    if (still || !rest) return;
    const element = group.current!;
    const large = element.getBoundingClientRect();
    const x = rest.left + rest.width / 2 - (large.left + large.width / 2);
    const y = rest.top + rest.height / 2 - (large.top + large.height / 2);
    const travel = element.animate(
      [
        { transform: 'none' },
        { transform: `translate(${x}px, ${y}px) scale(${rest.height / large.height})` },
      ],
      {
        duration: RETURN_MS * speed,
        delay: (TUMBLE_MS + READ_MS) * speed,
        easing: 'cubic-bezier(0.5, 0, 0.3, 1)',
        fill: 'forwards',
      },
    );
    return () => travel.cancel();
    // `still` only matters at the start: turning motion off ends the throw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const length = { '--tumble': `${TUMBLE_MS * speed}ms`, '--read': `${READ_MS * speed}ms` };
  return (
    <div
      className="throws"
      role="img"
      aria-label={still ? `Dice showing ${dice[0]} and ${dice[1]}` : 'Dice rolling'}
      style={length as CSSProperties}
    >
      <span className="throws-shade" />
      <div ref={group} className="dice-pair">
        <ThrownDie value={dice[0]} index={0} mine={player === HUMAN} fling={fling} />
        <ThrownDie value={dice[1]} index={1} mine={player === HUMAN} fling={fling} />
        <b className="throw-total">
          {dice[0] + dice[1]}
          {seven && dice[0] + dice[1] === 7 && <span className="throw-seven">7</span>}
        </b>
      </div>
    </div>
  );
};
