import { useEffect, useState, type CSSProperties } from 'react';
import type { GameEvent } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { Emblem } from '../art/index.ts';
import { bestMoment } from '../game/bestMoment.ts';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';

const PLANK_MS = 1800;
/** The score has time to stand still before the plank goes. */
const COUNT_MS = 1000;

interface WinPlankProps {
  won: Extract<GameEvent, { type: 'gameWon' }>;
  events: readonly GameEvent[];
  still: boolean;
  onDone: () => void;
}

/**
 * The result in one glance, across the board, until the full results take over. Any click or key
 * moves on. Screen readers skip it, because the results start with the same words.
 */
export const WinPlank = ({ won: { winner, points }, events, still, onDone }: WinPlankProps) => {
  const { total } = points[winner]!;
  const [score, setScore] = useState(still ? total : 0);
  const mine = winner === HUMAN;

  useEffect(() => {
    if (score >= total) return;
    const timer = setTimeout(() => setScore(score + 1), COUNT_MS / total);
    return () => clearTimeout(timer);
  }, [score, total]);

  useEffect(() => {
    const since = performance.now();
    const skip = (event: Event) => {
      // The press that brought the plank up is still on its way up the page.
      if (event.timeStamp > since) onDone();
    };
    const timer = setTimeout(onDone, PLANK_MS);
    addEventListener('click', skip);
    addEventListener('keydown', skip);
    return () => {
      clearTimeout(timer);
      removeEventListener('click', skip);
      removeEventListener('keydown', skip);
    };
  }, [onDone]);

  const { color, light, dark, ink } = playerStyle(winner);
  const paint = {
    '--paint': color,
    '--paint-light': light,
    '--paint-dark': dark,
    '--paint-ink': ink,
  };
  const moment = mine ? null : bestMoment(events);
  return (
    <div className={mine ? 'win-plank is-mine' : 'win-plank'} aria-hidden="true">
      <div style={paint as CSSProperties}>
        <Emblem player={winner} size={mine ? 150 : 84} />
        <p>
          <b>{mine ? 'You won' : `${nameOf(winner)} won`}</b>
          {moment && <span>{moment}</span>}
        </p>
        <p className="win-plank-score">
          <b>{score}</b>
          <span>points</span>
        </p>
      </div>
    </div>
  );
};
