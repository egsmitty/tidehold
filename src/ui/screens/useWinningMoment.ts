import { useEffect, useRef } from 'react';
import { finishAnimations } from '../motion/finish.ts';
import type { Stage, StageSnapshot } from '../motion/stage.ts';

/** Reports once that the win has been celebrated. A click or key press ends the celebration. */
export const useWinningMoment = (
  stage: Stage,
  victory: StageSnapshot['victory'],
  onShown?: () => void,
): void => {
  const act = victory?.act;
  const celebrating = act !== undefined && act !== 'over';
  useEffect(() => {
    if (!celebrating) return;
    const since = performance.now();
    const finish = (event: Event) => {
      // The click that won the game is still on its way up the page.
      if (event.timeStamp <= since) return;
      stage.clear();
      finishAnimations();
    };
    addEventListener('click', finish);
    addEventListener('keydown', finish);
    return () => {
      removeEventListener('click', finish);
      removeEventListener('keydown', finish);
    };
  }, [celebrating, stage]);

  const report = useRef(onShown);
  useEffect(() => {
    report.current = onShown;
  });
  useEffect(() => {
    if (act === 'over') report.current?.();
  }, [act]);
};
