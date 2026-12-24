import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Board, DevCard, GameEvent, PlayerId } from '../../engine/types.ts';
import { DevCardIcon, Emblem } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { describeEvents, nameOf, type LogEntry } from '../text/describe.ts';
import { Phrase } from '../text/Phrase.tsx';

const RECENT_LINES = 120;

interface LogProps {
  events: readonly GameEvent[];
  board: Board;
  /** How many play, to tell when an offer was refused by everyone. */
  players: number;
  /** Closed, it stays on the page unseen, so that screen readers still hear the news. */
  open: boolean;
  /** Opens a card someone played, to read what it does. */
  onCard?: (card: DevCard, player: PlayerId) => void;
}

/** The story of the game, newest last. Only visible events ever reach it. */
export const Log = memo(({ events, board, players, open, onCard }: LogProps) => {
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

  const heading = ({ id, player, turn }: LogEntry) => (
    <li key={id} className={player === HUMAN ? 'log-turn is-mine' : 'log-turn'}>
      <Emblem player={player!} size={22} />
      <b>{nameOf(player!)}</b> <span>Turn {turn}</span>
    </li>
  );
  const sentence = ({ id, player, parts, card, major, muted, underOwnName }: LogEntry) => {
    const words = <Phrase parts={parts} />;
    return (
      <li key={id} className={major ? 'log-major' : muted ? 'log-muted' : undefined}>
        {!underOwnName && player !== null && <Emblem player={player} size={20} />}
        {card && player !== null && onCard && open ? (
          <button type="button" className="log-card" onClick={() => onCard(card, player)}>
            <DevCardIcon card={card} size={24} />
            <span>{words}</span>
          </button>
        ) : (
          <span>{words}</span>
        )}
      </li>
    );
  };

  return (
    <div className={open ? 'log' : 'log is-closed'}>
      <ol
        ref={list}
        id="log"
        role="log"
        aria-live="polite"
        aria-label="Game log"
        tabIndex={open ? 0 : -1}
        onScroll={(event) => onScroll(event.currentTarget)}
      >
        {open && !showAll && lines.length > RECENT_LINES && (
          <li className="log-earlier">
            <button type="button" className="link" onClick={() => setShowAll(true)}>
              Show earlier lines
            </button>
          </li>
        )}
        {shown.map((line) => (line.turn !== null ? heading(line) : sentence(line)))}
      </ol>
    </div>
  );
});
Log.displayName = 'Log';
