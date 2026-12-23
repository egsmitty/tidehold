import type { PlayerView } from '../../engine/types.ts';
import { Modal } from '../components/Modal.tsx';

/** "Turn 41", or that the game has not got that far. */
export const turnText = (turn: number): string =>
  turn === 0 ? 'Still placing settlements' : `Turn ${turn}`;

/** Asked before something would overwrite the only save of a game that is not over. */
export const ReplaceGame = ({
  view,
  onReplace,
  onKeep,
}: {
  view: PlayerView;
  onReplace: () => void;
  onKeep: () => void;
}) => (
  <Modal title="Replace your unfinished game?" className="ask" closeLabel={null} onClose={onKeep}>
    <p>
      {turnText(view.turn)}, you have {view.own.totalPoints}{' '}
      {view.own.totalPoints === 1 ? 'point' : 'points'}. Only one game is kept, so you could not go
      back to it.
    </p>
    <div className="ask-answers">
      {/* Focused first, so that a second Enter does no harm. */}
      <button type="button" className="block block-primary" data-first onClick={onKeep}>
        Keep my game
      </button>
      <button type="button" className="block" onClick={onReplace}>
        Replace it
      </button>
    </div>
  </Modal>
);
