import { useEffect, useMemo, useState } from 'react';
import type { GameEvent } from '../../engine/types.ts';
import { awayNews } from '../game/awayNews.ts';
import { Phrase } from '../text/Phrase.tsx';

const SHOW_MS = 3000;

interface AwayNewsProps {
  events: readonly GameEvent[];
  /** Spots on the board are being chosen, and this must not lie over them. */
  hidden: boolean;
}

/** A strip above the prompt that says, as your turn starts, what the others' turns brought you. */
export const AwayNews = ({ events, hidden }: AwayNewsProps) => {
  const { turn, items } = useMemo(() => awayNews(events), [events]);
  // A game that was just opened starts without news: its player has not been away from anything.
  const [seen, setSeen] = useState(turn);
  const fresh = turn > seen && items.length > 0;
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => setSeen(turn), SHOW_MS);
    return () => clearTimeout(timer);
  }, [fresh, turn]);
  return (
    // Stays on the page, because screen readers only announce changes to what they know.
    <div className="away-news" aria-live="polite">
      {fresh && !hidden && (
        <p>
          {items.map((item, i) => (
            <span key={i}>
              <Phrase parts={item} size={24} showOnes />
              {i < items.length - 1 ? ', ' : '.'}
            </span>
          ))}
        </p>
      )}
    </div>
  );
};
