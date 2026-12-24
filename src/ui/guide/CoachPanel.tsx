import { useMemo } from 'react';
import type { Action } from '../../engine/types.ts';
import type { GameSnapshot } from '../game/controller.ts';
import { adviceFor, bigPicture } from './coach.ts';
import { usePointer } from './usePointer.ts';

/** The button that makes the move, where there is one. The board marks its own spots. */
const BUTTONS: Partial<Record<Action['type'], string>> = {
  roll: '.action-main',
  endTurn: '.action-main',
  buildRoad: '[data-tool="road"]',
  buildSettlement: '[data-tool="settlement"]',
  buildCity: '[data-tool="city"]',
  buyDevCard: '.build[aria-keyshortcuts="4"]',
  offerTrade: '.action-trade',
  supplyTrade: '.action-trade',
};

interface CoachPanelProps {
  snapshot: GameSnapshot;
  /** You can choose something now. */
  canChoose: boolean;
  onPlay: (action: Action) => void;
  onOff: () => void;
}

/** What a strong player would do here, why, and the strategy behind it. */
export const CoachPanel = ({ snapshot, canChoose, onPlay, onOff }: CoachPanelProps) => {
  const { view, suggestion } = snapshot;
  const ready = canChoose && suggestion !== null && typeof suggestion === 'object';
  const advice = useMemo(
    () => (ready ? adviceFor(view, suggestion) : null),
    [ready, view, suggestion],
  );
  const picture = useMemo(() => bigPicture(view), [view]);
  const free = view.phase.kind === 'setupRoad' || view.phase.kind === 'setupSettlement';
  usePointer(ready && !free ? (BUTTONS[suggestion.action.type] ?? null) : null);

  return (
    <section className="guide is-coach" aria-label="Coach">
      <header className="guide-head">
        <h2>Coach</h2>
        <button type="button" className="button button-small" onClick={onOff}>
          Turn off
        </button>
      </header>
      <div className="guide-body" aria-live="polite">
        {advice ? (
          <>
            <h3>{advice.move}</h3>
            <button
              type="button"
              className="button button-primary button-wide"
              onClick={() => ready && onPlay(suggestion.action)}
            >
              Do this
            </button>
            <ul className="guide-why">
              {advice.why.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="guide-idea">
              <b>{advice.idea.title}.</b> {advice.idea.text}
            </p>
            {advice.instead && (
              <p>
                <b>Next best:</b> {advice.instead}
              </p>
            )}
          </>
        ) : (
          <h3 className="guide-quiet">
            {!canChoose
              ? 'I will have a tip on your next move.'
              : suggestion === 'failed'
                ? 'No advice for this move. Trust your gut.'
                : 'Looking at the board…'}
          </h3>
        )}
        {picture.length > 0 && (
          <div className="guide-picture">
            <h4>The big picture</h4>
            <ul className="guide-why">
              {picture.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};
