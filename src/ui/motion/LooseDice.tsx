import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Sound } from '../sound/index.ts';
import { Cube } from './Dice.tsx';

/** Where the dice leave the hand, in pixels from the middle of the sea, and how fast. */
export interface Fling {
  x: number;
  y: number;
  /** Pixels per second. */
  vx: number;
  vy: number;
  /** How large a die is in the hand. */
  size: number;
}

/** Moving less than this is a click, which rolls them from where they lie. */
const CLICK_PX = 8;
/** Let go this near to their place and this slowly, they are put down again. */
const HOME_PX = 46;
const STILL_SPEED = 260;
/** Only the last bit of the movement counts for how they fly. */
const AIM_MS = 90;
const RATTLE_PX = 70;
const RATTLE_GAP_MS = 95;
const DEGREES_PER_PX = 1.3;
/** If nothing comes of the throw, they go back to their place. */
const GIVE_UP_MS = 2500;
/** The outline that shows how far they may go lies this far inside the edge: see motion.css. */
const EDGE_PX = 12;

const LOOSE_DICE = '.loose-dice';

const flingFrom = (dice: Element, vx = 0, vy = 0): Fling | null => {
  const sea = dice.closest('.sea')?.getBoundingClientRect();
  if (!sea) return null;
  const box = dice.getBoundingClientRect();
  return {
    x: box.left + box.width / 2 - (sea.left + sea.width / 2),
    y: box.top + box.height / 2 - (sea.top + sea.height / 2),
    vx,
    vy,
    size: dice.querySelector('span')!.getBoundingClientRect().width,
  };
};

/** For a roll by button or key: the dice set off from where they lie. */
export const flingFromTable = (): Fling | null => {
  const dice = document.querySelector(LOOSE_DICE);
  return dice && flingFrom(dice);
};

/**
 * The dice before your roll. Pick them up, shake them and throw them across the table, or click
 * them. Only for the pointer: keyboards and screen readers have the Roll button, which does the
 * same. How they are thrown changes the way they fly, never what they show.
 */
export const LooseDice = ({
  sound,
  onRoll,
}: {
  sound: Sound;
  onRoll: (fling: Fling | null) => void;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  const grip = useRef({
    x: 0,
    y: 0,
    far: 0,
    turnX: 0,
    turnY: 0,
    rattled: 0,
    rattledAt: 0,
    /** How far they can be carried without leaving the table. */
    range: { left: 0, right: 0, top: 0, bottom: 0 },
    trail: [] as { x: number; y: number; at: number }[],
  });
  const giveUp = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(giveUp.current), []);

  const place = (x: number, y: number) => {
    const { turnX, turnY } = grip.current;
    const { style } = box.current!;
    style.translate = `${x}px ${y}px`;
    style.setProperty('--turn-x', `${turnX}deg`);
    style.setProperty('--turn-y', `${turnY}deg`);
  };
  const putDown = () => {
    setHeld(false);
    grip.current.turnX = grip.current.turnY = 0;
    place(0, 0);
  };
  const pickUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || held) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    clearTimeout(giveUp.current);
    const table = event.currentTarget.closest('.sea')!.getBoundingClientRect();
    const box = event.currentTarget.getBoundingClientRect();
    const edge = EDGE_PX + box.height * 0.45;
    Object.assign(grip.current, {
      x: event.clientX,
      y: event.clientY,
      far: 0,
      rattled: 0,
      range: {
        left: table.left + edge - box.left,
        right: table.right - edge - box.right,
        top: table.top + edge - box.top,
        bottom: table.bottom - edge - box.bottom,
      },
      trail: [{ x: event.clientX, y: event.clientY, at: event.timeStamp }],
    });
    setHeld(true);
  };
  const shake = (event: PointerEvent<HTMLDivElement>) => {
    if (!held || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const now = grip.current;
    const last = now.trail.at(-1)!;
    const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
    now.turnX -= dy * DEGREES_PER_PX;
    now.turnY += dx * DEGREES_PER_PX;
    now.rattled += Math.hypot(dx, dy);
    const [x, y] = [event.clientX - now.x, event.clientY - now.y];
    now.far = Math.max(now.far, Math.hypot(x, y));
    now.trail.push({ x: event.clientX, y: event.clientY, at: event.timeStamp });
    if (now.trail.length > 40) now.trail.shift();
    if (now.rattled > RATTLE_PX && event.timeStamp - now.rattledAt > RATTLE_GAP_MS) {
      now.rattled = 0;
      now.rattledAt = event.timeStamp;
      sound.play('rattle');
    }
    const { left, right, top, bottom } = now.range;
    place(Math.max(left, Math.min(right, x)), Math.max(top, Math.min(bottom, y)));
  };
  const letGo = (event: PointerEvent<HTMLDivElement>) => {
    if (!held || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { x, y, far, trail } = grip.current;
    const start = trail.find(({ at }) => event.timeStamp - at < AIM_MS) ?? trail.at(-1)!;
    const seconds = Math.max(event.timeStamp - start.at, 16) / 1000;
    const vx = (event.clientX - start.x) / seconds;
    const vy = (event.clientY - start.y) / seconds;
    const away = Math.hypot(event.clientX - x, event.clientY - y);
    if (far > CLICK_PX && away < HOME_PX && Math.hypot(vx, vy) < STILL_SPEED) return putDown();
    giveUp.current = setTimeout(putDown, GIVE_UP_MS);
    onRoll(flingFrom(event.currentTarget, vx, vy));
  };
  return (
    <div
      ref={box}
      className="loose-dice"
      data-held={held}
      aria-hidden="true"
      onPointerDown={pickUp}
      onPointerMove={shake}
      onPointerUp={letGo}
      onPointerCancel={putDown}
    >
      <span>
        <Cube value={5} />
      </span>
      <span>
        <Cube value={2} />
      </span>
      <p>Grab and throw!</p>
    </div>
  );
};
