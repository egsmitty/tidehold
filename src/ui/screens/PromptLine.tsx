import type { PlayerId } from '../../engine/types.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';
import { promptFor } from './prompt.ts';
import type { Tool } from './Tray.tsx';
import type { usePlacement } from './usePlacement.ts';

interface PromptLineProps {
  snapshot: GameSnapshot;
  tool: Tool | null;
  placement: ReturnType<typeof usePlacement>;
  /** The human can choose something now. */
  canChoose: boolean;
  /** Whose dice are in the air. */
  roller: PlayerId | null;
  /** Why the last move was turned down, for a moment. */
  refusal: string | null;
  /** Something that just happened to you; it goes before everything else. */
  news: string | null;
  suggestMoves: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onSuggest: () => void;
  onSkip?: () => void;
}

/** The line under the board: what the game is waiting for, and the buttons that go with it. */
export const PromptLine = ({
  snapshot,
  tool,
  placement,
  canChoose,
  roller,
  refusal,
  news,
  suggestMoves,
  onConfirm,
  onCancel,
  onSuggest,
  onSkip,
}: PromptLineProps) => {
  const count = placement.chosen.length;
  const thinking = snapshot.suggestion === 'thinking';
  return (
    <div className={canChoose ? 'prompt is-yours' : 'prompt'}>
      <p role="status">
        {snapshot.introOpen
          ? 'Roll to see who goes first.'
          : (news ??
            (roller !== null
              ? `${nameOf(roller)} ${roller === HUMAN ? 'roll' : 'rolls'} the dice.`
              : (refusal ?? placement.text ?? promptFor(snapshot, tool, placement.freeRoad))))}
      </p>
      {count > 0 && (
        <button type="button" className="button button-primary" onClick={onConfirm}>
          Confirm <kbd aria-hidden="true">Enter</kbd>
        </button>
      )}
      {(count > 0 || (placement.targets && tool)) && (
        <button type="button" className="button" onClick={onCancel}>
          Cancel <kbd aria-hidden="true">Esc</kbd>
        </button>
      )}
      {count === 0 && suggestMoves && canChoose && (
        <ActionButton
          shortcut="S"
          reason={thinking ? 'Thinking it over.' : null}
          onClick={onSuggest}
        >
          {thinking ? 'Thinking' : 'Suggest a move'}
        </ActionButton>
      )}
      {onSkip && (
        <button type="button" className="button" onClick={onSkip}>
          Skip <kbd aria-hidden="true">Space</kbd>
        </button>
      )}
    </div>
  );
};
