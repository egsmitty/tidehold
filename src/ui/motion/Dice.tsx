import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Die, DieFace } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { READ_MS, RETURN_MS, TUMBLE_MS } from './scene.ts';
import type { Fling } from './LooseDice.tsx';
import type { Toss } from './stage.ts';
import { tumble } from './tumble.ts';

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

/** A solid die that flies in, bounces twice and comes to rest on `value`. */
const ThrownDie = ({
  value,
  index,
  mine,
  flung,
}: {
  value: number;
  index: number;
  mine: boolean;
  flung: boolean;
}) => (
  <span
    className={flung ? 'throw is-flung' : 'throw'}
    style={
      {
        '--from-x': `${(mine ? 1.6 : -4.4) + index * 0.8}em`,
        '--from-y': `${(mine ? 3.6 : -2.4) - index * 0.6}em`,
        '--spin-x': `${(mine ? 1 : -1) * (620 + index * 130)}deg`,
        '--spin-y': `${(mine ? -1 : 1) * (540 - index * 170)}deg`,
        '--spin-z': `${70 - index * 150}deg`,
      } as CSSProperties
    }
  >
    <span className="throw-shadow" />
    <span className="throw-hop">
      <Cube value={value} />
    </span>
  </span>
);

/** Between the table's edge and a die that lies against it, as a share of a die. */
const RIM = 0.16;
/** A die on edge is wider than one that lies flat. */
const HALF_WIDTH = 0.7;
/** From where they stopped to the middle, before anyone has finished reading them. */
const GATHER_MS = 300;
/** How much larger a die looks at the top of a hop. */
const HOP = 0.3;
/** Half of a turning die at its widest, corners and perspective included. */
const HALF_CORNERS = 0.76;
/** The outline around the table, in pixels from its edge: see motion.css. */
const OUTLINE_PX = 12;

/**
 * Lets the dice in `group` roll as they were thrown, inside the box around them, and brings them
 * to the middle once they have stopped.
 */
const rollByHand = (
  group: HTMLElement,
  { x, y, vx, vy, size }: Fling,
  pace: number,
  onKnock: (() => void) | undefined,
): (() => void) => {
  const table = group.parentElement!.getBoundingClientRect();
  const thrown = [...group.querySelectorAll<HTMLElement>('.throw')];
  const boxes = thrown.map((die) => die.getBoundingClientRect());
  const die = boxes[0]!.width;
  const middle = { x: table.left + table.width / 2, y: table.top + table.height / 2 };
  const margin = (HALF_WIDTH + RIM) * die;
  const inHand = size / die;
  const [rolling, gathering] = [TUMBLE_MS * pace, GATHER_MS * pace];
  const { frames, knocks } = tumble({
    die,
    reach: {
      x: Math.max(table.width / 2 - margin, 0),
      y: Math.max(table.height / 2 - margin, 0),
    },
    from: [
      { x: x - 0.6 * size, y },
      { x: x + 0.6 * size, y },
    ],
    velocity: { x: vx, y: vy },
    seconds: rolling / 1000,
  });
  const whole = rolling + gathering;
  const timing = { duration: whole, fill: 'both' } as const;
  const animations = thrown.flatMap((element, i) => {
    const path = frames[i]!;
    const home = {
      x: boxes[i]!.left + die / 2 - middle.x,
      y: boxes[i]!.top + die / 2 - middle.y,
    };
    const at = (step: number) => ((step / (path.length - 1)) * rolling) / whole;
    const slide = path.map((frame, step): Keyframe => ({
      offset: at(step),
      transform: `translate(${(frame.x - home.x).toFixed(1)}px, ${(frame.y - home.y).toFixed(1)}px)`,
      ...(step === path.length - 1 && { easing: 'cubic-bezier(0.5, 0, 0.3, 1)' }),
    }));
    const hop = path.map(({ x, y, lift }, step): Keyframe => {
      // They grow from the size they had in the hand.
      const grown = Math.min(1, inHand + (1 - inHand) * (step / (path.length * 0.12)));
      // Near the rim they hop lower, so that no corner sticks out over the outline.
      const room = Math.min(table.width / 2 - Math.abs(x), table.height / 2 - Math.abs(y));
      const most = (room - OUTLINE_PX) / (HALF_CORNERS * die);
      return { transform: `scale(${Math.min(grown + lift * HOP * grown, most).toFixed(3)})` };
    });
    const turn = path.map(({ turnX, turnY, turnZ }): Keyframe => ({
      transform: `translateZ(calc(-1 * var(--half))) rotateX(${turnX.toFixed(1)}deg) rotateY(${turnY.toFixed(1)}deg) rotateZ(${turnZ.toFixed(1)}deg)`,
    }));
    return [
      element.animate([...slide, { offset: 1, transform: 'none' }], timing),
      element.querySelector('.throw-hop')!.animate(hop, {
        ...timing,
        duration: rolling,
      }),
      element.querySelector('.cube')!.animate(turn, { ...timing, duration: rolling }),
    ];
  });
  const timers = knocks.map((share) => setTimeout(() => onKnock?.(), share * rolling));
  return () => {
    animations.forEach((animation) => animation.cancel());
    timers.forEach(clearTimeout);
  };
};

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
  onKnock,
}: {
  toss: Toss;
  target: string;
  pace: number;
  still: boolean;
  /** Turns a total of 7 red, for a roll that wakes the robber. */
  seven?: boolean;
  /** How they left the player's hand. */
  fling?: Fling | null;
  /** They hit the rim or each other. */
  onKnock?: () => void;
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

  const flung = fling !== null && !still;
  useLayoutEffect(() => {
    if (!flung) return;
    return rollByHand(group.current!, fling, speed, onKnock);
    // The way they left the hand never changes on the way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const length = { '--tumble': `${TUMBLE_MS * speed}ms`, '--read': `${READ_MS * speed}ms` };
  return (
    <div
      className={flung ? 'throws has-flung' : 'throws'}
      role="img"
      aria-label={still ? `Dice showing ${dice[0]} and ${dice[1]}` : 'Dice rolling'}
      style={length as CSSProperties}
    >
      <span className="throws-shade" />
      <div ref={group} className="dice-pair">
        <ThrownDie value={dice[0]} index={0} mine={player === HUMAN} flung={flung} />
        <ThrownDie value={dice[1]} index={1} mine={player === HUMAN} flung={flung} />
        <b className="throw-total">
          {dice[0] + dice[1]}
          {seven && dice[0] + dice[1] === 7 && <span className="throw-seven">7</span>}
        </b>
      </div>
    </div>
  );
};
