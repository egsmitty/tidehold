import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CASCADE_AT, RIFFLE_AT, SHUFFLE_MS, drawShuffle } from '../motion/shuffle.ts';
import type { Sound } from '../sound/index.ts';

const TITLE_MS = 2200;
/** The canvas in its own units; the styles decide how large it is drawn. */
const [WIDTH, HEIGHT] = [760, 420];
const SPARKS = Array.from({ length: 22 }, (_, i) => i);

interface GameStartProps {
  /** How long it takes compared with medium speed. */
  pace: number;
  /** Nothing moves: only the words. */
  still: boolean;
  sound: Sound;
  onDone: () => void;
}

/**
 * Between the roll-off and the first settlement: the deck is shuffled, with a bridge, and the
 * game is declared open. Any click or key moves on.
 */
export const GameStart = ({ pace, still, sound, onDone }: GameStartProps) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [act, setAct] = useState<'shuffle' | 'title'>(still ? 'title' : 'shuffle');

  useEffect(() => {
    if (act !== 'shuffle') return;
    const element = canvas.current!;
    const scale = Math.min(2, devicePixelRatio);
    element.width = WIDTH * scale;
    element.height = HEIGHT * scale;
    const context = element.getContext('2d')!;
    const began = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const time = (now - began) / pace;
      if (time >= SHUFFLE_MS) return setAct('title');
      context.setTransform(scale, 0, 0, scale, (WIDTH / 2) * scale, (HEIGHT - 46) * scale);
      context.clearRect(-WIDTH / 2, -HEIGHT, WIDTH, HEIGHT * 2);
      drawShuffle(context, Math.max(0, time));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const sounds = [RIFFLE_AT, CASCADE_AT].map((at) =>
      setTimeout(() => sound.play('shuffle', pace), at * pace),
    );
    return () => {
      cancelAnimationFrame(frame);
      sounds.forEach(clearTimeout);
    };
  }, [act, pace, sound]);

  useEffect(() => {
    if (act !== 'title') return;
    sound.play('start');
    const timer = setTimeout(onDone, TITLE_MS * pace);
    return () => clearTimeout(timer);
  }, [act, pace, sound, onDone]);

  useEffect(() => {
    const since = performance.now();
    const skip = (event: Event) => {
      // The press that closed the roll-off is still on its way up the page.
      if (event.timeStamp <= since) return;
      event.preventDefault();
      event.stopPropagation();
      onDone();
    };
    addEventListener('click', skip, true);
    addEventListener('keydown', skip, true);
    return () => {
      removeEventListener('click', skip, true);
      removeEventListener('keydown', skip, true);
    };
  }, [onDone]);

  return (
    <div className="game-start" data-act={act} style={{ '--start-pace': pace } as CSSProperties}>
      {act === 'shuffle' ? (
        <canvas ref={canvas} aria-hidden="true" />
      ) : (
        <>
          <div className="start-rays" aria-hidden="true" />
          <div className="start-sparks" aria-hidden="true">
            {SPARKS.map((i) => (
              <i key={i} style={{ rotate: `${(i * 360) / SPARKS.length + (i % 3) * 5}deg` }} />
            ))}
          </div>
          <p className="start-title" role="status" data-text="Game Start">
            Game Start
          </p>
        </>
      )}
    </div>
  );
};
