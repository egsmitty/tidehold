import { useEffect, useState, type CSSProperties } from 'react';
import type { GameEvent } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { Emblem } from '../art/index.ts';
import { bestMoment } from '../game/bestMoment.ts';
import { HUMAN } from '../game/controller.ts';
import { Confetti } from '../motion/Confetti.tsx';
import type { Sound } from '../sound/index.ts';
import { nameOf } from '../text/describe.ts';

/** The whole show. Without motion there is only the result to read. */
const SHOW_MS = 9000;
const STILL_MS = 4000;
/** The score counts up while the title is still landing. */
const COUNT_MS = 1600;
/** Someone who was still clicking when the game ended should not miss it. */
const NO_SKIP_MS = 1000;

/** Fireworks: when, where on the screen in percent, and how large. */
const BURSTS: readonly [at: number, x: number, y: number, size: number][] = [
  [350, 20, 28, 1],
  [800, 80, 24, 1.15],
  [1500, 50, 14, 0.9],
  [2150, 12, 58, 1.1],
  [2600, 88, 55, 1],
  [3400, 32, 16, 1.2],
  [3850, 70, 18, 1],
  [4700, 16, 34, 1.15],
  [5100, 84, 36, 1.2],
  [5900, 50, 12, 1.35],
  [6300, 24, 60, 1],
  [6600, 77, 62, 1.1],
  [7100, 35, 20, 1.2],
  [7350, 66, 22, 1.25],
  [7600, 50, 70, 1.3],
];
const SPARKS = Array.from({ length: 20 }, (_, i) => i);

const CROWN = 'M4 34 0 8l14 11L25 0l11 19L50 8l-4 26Z';

interface WinPlankProps {
  won: Extract<GameEvent, { type: 'gameWon' }>;
  events: readonly GameEvent[];
  still: boolean;
  sound: Sound;
  onDone: () => void;
}

/**
 * The end of a game gets a show of its own, at every game speed: fireworks, light and the
 * winner's name across the table, until the full results take over. After the first second any
 * click or key moves on. Screen readers skip it, because the results start with the same words.
 */
export const WinPlank = ({
  won: { winner, points },
  events,
  still,
  sound,
  onDone,
}: WinPlankProps) => {
  const { total } = points[winner]!;
  const [score, setScore] = useState(still ? total : 0);
  const mine = winner === HUMAN;

  useEffect(() => {
    if (score >= total) return;
    const timer = setTimeout(() => setScore(score + 1), COUNT_MS / total);
    return () => clearTimeout(timer);
  }, [score, total]);

  useEffect(() => {
    if (still) return;
    const timers = BURSTS.map(([at]) => setTimeout(() => sound.play('firework'), at));
    return () => timers.forEach(clearTimeout);
  }, [still, sound]);

  useEffect(() => {
    const since = performance.now();
    const skip = (event: Event) => {
      if (event.timeStamp > since + NO_SKIP_MS) onDone();
    };
    const timer = setTimeout(onDone, still ? STILL_MS : SHOW_MS);
    addEventListener('click', skip);
    addEventListener('keydown', skip);
    return () => {
      clearTimeout(timer);
      removeEventListener('click', skip);
      removeEventListener('keydown', skip);
    };
  }, [still, onDone]);

  const { color, light, dark, ink } = playerStyle(winner);
  const paint = {
    '--paint': color,
    '--paint-light': light,
    '--paint-dark': dark,
    '--paint-ink': ink,
  };
  const moment = mine ? null : bestMoment(events);
  const title = mine ? 'Victory!' : `${nameOf(winner)} won`;
  return (
    <div
      className={mine ? 'win-plank is-mine' : 'win-plank'}
      style={paint as CSSProperties}
      aria-hidden="true"
    >
      {!still && (
        <>
          <i className="win-rays" />
          <div className="win-fireworks">
            {BURSTS.map(([at, x, y, size], burst) => (
              <div
                key={at}
                data-hue={burst % 3}
                style={
                  {
                    left: `${x}%`,
                    top: `${y}%`,
                    '--at': `${at}ms`,
                    '--size': size,
                  } as CSSProperties
                }
              >
                {SPARKS.map((i) => (
                  <i key={i} style={{ rotate: `${(i * 360) / SPARKS.length}deg` }} />
                ))}
              </div>
            ))}
          </div>
          {mine && <Confetti winner={winner} />}
        </>
      )}
      <div className="win-words">
        <div className="win-crest">
          <svg viewBox="0 0 50 36" className="win-crown">
            <path d={CROWN} />
          </svg>
          <Emblem player={winner} size={170} />
        </div>
        <p className="win-title" data-text={title}>
          {title}
        </p>
        <p className="win-plank-score">
          {mine && 'You won with '}
          <b>{score}</b> points
        </p>
        {moment && <p className="win-moment">{moment}</p>}
      </div>
      <p className="win-skip">Click to see the results</p>
    </div>
  );
};
