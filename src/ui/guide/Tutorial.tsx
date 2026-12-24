import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { GameTable, GameSnapshot } from '../game/controller.ts';
import { LessonArt } from './LessonArt.tsx';
import { LAST_LESSON, LESSONS, nextLesson } from './lessons.ts';
import { placeBubble, type Box, type Place } from './place.ts';
import { loadSeen, saveSeen } from './seen.ts';

interface TutorialProps {
  controller: GameTable;
  snapshot: GameSnapshot;
  /** Dice or cards are still moving: wait before explaining the result. */
  waiting: boolean;
  onCoach: () => void;
  onOff: () => void;
}

const same = (a: object | null, b: object | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A light on what the lesson is about, and a bubble beside it. Both follow it around: panels open
 * and close, and windows change size.
 */
const Bubble = ({ point, children }: { point: string | undefined; children: ReactNode }) => {
  const bubble = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Box | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  useLayoutEffect(() => {
    let frame = 0;
    const follow = () => {
      const box = point ? document.querySelector(point)?.getBoundingClientRect() : undefined;
      const target = box?.width
        ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom }
        : null;
      const { offsetWidth: width, offsetHeight: height } = bubble.current!;
      const next = placeBubble(
        target,
        { width, height },
        { width: innerWidth, height: innerHeight },
      );
      setSpot((old) => (same(old, target) ? old : target));
      setPlace((old) => (same(old, next) ? old : next));
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [point]);
  return (
    <>
      {spot && (
        <div
          className="tutor-spot"
          aria-hidden="true"
          style={{
            left: spot.left,
            top: spot.top,
            width: spot.right - spot.left,
            height: spot.bottom - spot.top,
          }}
        />
      )}
      <div
        ref={bubble}
        className="tutor"
        data-side={place?.side ?? undefined}
        aria-live="polite"
        style={
          {
            left: place?.left ?? 0,
            top: place?.top ?? 0,
            '--arrow': `${place?.arrow ?? 0}px`,
          } as CSSProperties
        }
      >
        {children}
      </div>
    </>
  );
};

/** Explains each part of the game the first time it matters. Opponents wait until it is read. */
export const Tutorial = ({ controller, snapshot, waiting, onCoach, onOff }: TutorialProps) => {
  const [seen, setSeen] = useState(loadSeen);
  /** The lesson whose reason has been asked for. */
  const [asked, setAsked] = useState<string | null>(null);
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

  const readCount = LESSONS.filter(({ id }) => seen.includes(id)).length;

  return (
    <section className="tutorial" aria-label="Tutorial">
      <b>Tutorial</b>
      <span>
        {readCount} of {LESSONS.length}
      </span>
      <button type="button" className="button button-small" onClick={onOff}>
        Turn off
      </button>
      {step === LAST_LESSON && (
        <Bubble point={undefined}>
          <h3>You know the game!</h3>
          <p>Want tips on playing well? The coach suggests moves.</p>
          <div className="tutor-foot">
            <button
              type="button"
              className="button"
              onClick={() => {
                read(LAST_LESSON);
                onOff();
              }}
            >
              No thanks
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                read(LAST_LESSON);
                onCoach();
              }}
            >
              Turn on the coach
            </button>
          </div>
        </Bubble>
      )}
      {lesson && (
        <Bubble key={lesson.id} point={lesson.point}>
          <h3>{lesson.title}</h3>
          {lesson.art && <LessonArt art={lesson.art} />}
          <p>{lesson.text(view)}</p>
          {asked === lesson.id && <p className="tutor-why">{lesson.because}</p>}
          <div className="tutor-foot">
            {lesson.because && asked !== lesson.id && (
              <button type="button" className="button" onClick={() => setAsked(lesson.id)}>
                Why?
              </button>
            )}
            <button type="button" className="button button-primary" onClick={() => read(lesson.id)}>
              Got it
            </button>
          </div>
        </Bubble>
      )}
    </section>
  );
};
