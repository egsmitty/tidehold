import { useCallback, useEffect, useRef, useState } from 'react';
import type { DevCard, PlayerId, PlayerView } from '../../engine/types.ts';
import { HUMAN, type GameController } from '../game/controller.ts';
import type { Stage } from '../motion/stage.ts';

type PhaseKind = PlayerView['phase']['kind'];

interface Inspected {
  card: DevCard;
  /** Who played it; null for a card of your own. */
  by: PlayerId | null;
  /** The phase it was opened in. */
  during: PhaseKind;
}
const NEEDS_ANSWER = new Set<PhaseKind>(['discarding', 'stealing', 'tradePending', 'marketDay']);
/** When a card on its way from the deck is held up in the middle. */
const DRAWN_MS = 560;

/** The development card held up to read, if any. */
export const useInspected = (controller: GameController, stage: Stage, phaseKind: PhaseKind) => {
  const [inspected, setInspected] = useState<Inspected | null>(null);
  // A bought card is held up to read once it has been drawn. Any other move puts it away.
  const showing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const stop = controller.onEvents((events, after) => {
      const bought = events.find((e) => e.type === 'boughtDevCard' && e.player === HUMAN);
      if (bought?.type !== 'boughtDevCard' || !bought.card || after.phase.kind === 'gameOver')
        return;
      const { card } = bought;
      showing.current = setTimeout(
        () => {
          showing.current = undefined;
          setInspected({ card, by: null, during: after.phase.kind });
        },
        stage.still ? 0 : DRAWN_MS * stage.pace,
      );
    });
    return () => {
      stop();
      clearTimeout(showing.current);
      showing.current = undefined;
    };
  }, [controller, stage]);

  // Something that needs an answer goes before a card that is only being read.
  const reading =
    inspected && (inspected.during === phaseKind || !NEEDS_ANSWER.has(phaseKind))
      ? inspected
      : null;

  const inspect = useCallback(
    (card: DevCard, by: PlayerId | null) => setInspected({ card, by, during: phaseKind }),
    [phaseKind],
  );
  return {
    reading,
    /** Also true while something else has to be answered first. */
    isOpen: inspected !== null,
    inspect,
    close: () => setInspected(null),
    /** Puts the card away, and one still on its way from the deck. */
    clear: () => {
      clearTimeout(showing.current);
      showing.current = undefined;
      setInspected(null);
    },
    /** Whether a bought card is still on its way. */
    isComing: () => showing.current !== undefined,
  };
};
