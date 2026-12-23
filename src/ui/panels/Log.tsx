import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Board, DevCard, GameEvent, PlayerId } from '../../engine/types.ts';
import { Emblem } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { describeEvents, nameOf } from '../text/describe.ts';

const RECENT_LINES = 120;

interface LogProps {
  events: readonly GameEvent[];
  board: Board;
  /** How many play, to tell when an offer was refused by everyone. */
  players: number;
  /** Opens a card someone played, to read what it does. */
  onCard?: (card: DevCard, player: PlayerId) => void;
}

/** The story of the game, newest last. Only visible events ever reach it. */
export const Log = memo(({ events, board, players, onCard }: LogProps) => {
  const [showAll, setShowAll] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const lines = useMemo(() => describeEvents(events, board, players), [events, board, players]);
  const shown = showAll ? lines : lines.slice(-RECENT_LINES);

  // Follows the newest line until the reader scrolls up. Only a real upward scroll counts: the
  // list also changes height when a panel opens beside it, and that must not stop it.
  const following = useRef(true);
  const last = useRef({ top: 0, height: 0 });
  useEffect(() => {
    const element = list.current!;
    const follow = () => {
      if (following.current) element.scrollTop = element.scrollHeight;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(element);
    return () => observer.disconnect();
  }, [lines]);
  const onScroll = (element: HTMLElement) => {
    const { scrollTop: top, clientHeight: height, scrollHeight } = element;
    if (scrollHeight - top - height < 24) following.current = true;
    else if (top < last.current.top && height === last.current.height) following.current = false;
    last.current = { top, height };
  };

  return (
    <section className="log" aria-label="Game log">
      <h2>Log</h2>
      <ol
        ref={list}
        id="log"
        role="log"
        aria-live="polite"
        aria-label="Game log"
        tabIndex={0}
        onScroll={(event) => onScroll(event.currentTarget)}
      >
        {!showAll && lines.length > RECENT_LINES && (
          <li className="log-earlier">
            <button type="button" className="link" onClick={() => setShowAll(true)}>
              Show earlier lines
            </button>
          </li>
        )}
        {shown.map((line) =>
          line.turn !== null ? (
            <li key={line.id} className={line.player === HUMAN ? 'log-turn is-mine' : 'log-turn'}>
              <Emblem player={line.player!} size={22} />
              <b>{nameOf(line.player!)}</b> <span>Turn {line.turn}</span>
            </li>
          ) : (
            <li key={line.id} className={line.major ? 'log-major' : undefined}>
              {line.player === null ? (
                <span className="log-gap" />
              ) : (
                <Emblem player={line.player} size={20} />
              )}
              {line.card && line.player !== null && onCard ? (
                <button
                  type="button"
                  className="log-card"
                  onClick={() => onCard(line.card!, line.player!)}
                >
                  {line.text}
                </button>
              ) : (
                <span>{line.text}</span>
              )}
            </li>
          ),
        )}
      </ol>
    </section>
  );
});
Log.displayName = 'Log';
