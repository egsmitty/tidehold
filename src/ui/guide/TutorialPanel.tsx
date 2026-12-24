import { useEffect, useMemo, useState } from 'react';
import type { GameController, GameSnapshot } from '../game/controller.ts';
import { LAST_LESSON, LESSONS, nextLesson, whatNow } from './lessons.ts';
import { loadSeen, saveSeen } from './seen.ts';
import { usePointer } from './usePointer.ts';

interface TutorialPanelProps {
  controller: GameController;
  snapshot: GameSnapshot;
  /** Dice or cards are still moving: wait before explaining the result. */
  waiting: boolean;
  onRules: () => void;
  onCoach: () => void;
  onOff: () => void;
}

/** Explains each part of the game the first time it matters. Opponents wait until it is read. */
export const TutorialPanel = ({
  controller,
  snapshot,
  waiting,
  onRules,
  onCoach,
  onOff,
}: TutorialPanelProps) => {
  const [seen, setSeen] = useState(loadSeen);
  const { view, events, legal, introOpen } = snapshot;
  const next = useMemo(
    () => (introOpen ? null : nextLesson({ view, events, legal }, seen)),
    [view, events, legal, introOpen, seen],
  );
  const step = waiting ? null : next;

  // Even while the dice roll, so that no opponent slips in before the lesson appears.
  const holds = next !== null;
  useEffect(() => {
    controller.setPaused(holds, 'lesson');
    return () => controller.setPaused(false, 'lesson');
  }, [controller, holds]);

  const read = (id: string) => {
    const all = [...new Set([...seen, id])];
    setSeen(all);
    saveSeen(all);
  };
  const lesson = step === LAST_LESSON ? null : step;
  // Doing what a lesson is about is as good as reading it to the end.
  const lessonId = lesson?.id;
  useEffect(() => {
    if (lessonId === undefined) return;
    return () => {
      const { view, events, legal } = controller.getSnapshot();
      const { when } = LESSONS.find(({ id }) => id === lessonId)!;
      if (when({ view, events, legal })) return;
      setSeen((old) => {
        const all = [...new Set([...old, lessonId])];
        saveSeen(all);
        return all;
      });
    };
  }, [controller, lessonId]);

  usePointer(lesson?.point ?? null);
  const readCount = LESSONS.filter(({ id }) => seen.includes(id)).length;

  return (
    <section className="guide is-tutorial" aria-label="Tutorial">
      <header className="guide-head">
        <h2>Tutorial</h2>
        <span className="guide-count">
          {readCount} of {LESSONS.length}
        </span>
        <button type="button" className="button button-small" onClick={onOff}>
          Turn off
        </button>
      </header>
      <div className="guide-body" aria-live="polite">
        {step === LAST_LESSON ? (
          <>
            <h3>You know the game</h3>
            <p>
              You have seen a whole game&apos;s worth of turns. From here on it is about playing
              well, and the coach can help with that: it suggests moves and explains the strategy
              behind them.
            </p>
            <button
              type="button"
              className="button button-primary button-wide"
              onClick={() => {
                read(LAST_LESSON);
                onCoach();
              }}
            >
              Turn on the coach
            </button>
            <button
              type="button"
              className="button button-wide"
              onClick={() => {
                read(LAST_LESSON);
                onOff();
              }}
            >
              Play on my own
            </button>
          </>
        ) : lesson ? (
          <>
            <h3>{lesson.title}</h3>
            <p>{lesson.text(view)}</p>
            {lesson.because && (
              <p className="guide-idea">
                <b>Why?</b> {lesson.because}
              </p>
            )}
            <button
              type="button"
              className="button button-primary button-wide"
              onClick={() => read(lesson.id)}
            >
              Got it
            </button>
          </>
        ) : (
          <>
            <h3>What now?</h3>
            <p>{introOpen ? 'Roll to see who goes first.' : waiting ? '…' : whatNow(view)}</p>
            <button type="button" className="button button-wide" onClick={onRules}>
              Look something up
            </button>
          </>
        )}
      </div>
    </section>
  );
};
