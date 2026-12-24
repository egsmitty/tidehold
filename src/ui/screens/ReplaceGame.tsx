import type { PlayerView } from '../../engine/types.ts';
import { GAME_TITLE } from '../../shared/strings.ts';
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

/** Asked before a game is given up for good. */
export const QuitGame = ({
  over,
  online = false,
  onQuit,
  onKeep,
}: {
  /** The game has ended, so only its result would be lost. */
  over: boolean;
  /** Others are playing too. */
  online?: boolean;
  onQuit: () => void;
  onKeep: () => void;
}) => (
  <Modal title="Quit this game?" className="ask" closeLabel={null} onClose={onKeep}>
    <p>
      {online && 'The game ends for everyone. '}
      {over
        ? 'You will not be able to see its result again.'
        : 'It ends here, and you cannot come back to it. To play on another time, choose Save For Later.'}
    </p>
    <div className="ask-answers">
      <button type="button" className="block block-primary" data-first onClick={onKeep}>
        {over ? 'Go back' : 'Keep playing'}
      </button>
      <button type="button" className="block" onClick={onQuit}>
        Quit
      </button>
    </div>
  </Modal>
);

/** Asked before a player leaves a game that others are still playing. */
export const LeaveRoom = ({ onLeave, onKeep }: { onLeave: () => void; onKeep: () => void }) => (
  <Modal title="Leave the game?" className="ask" closeLabel={null} onClose={onKeep}>
    <p>
      A bot plays on in your place. You can come back with the same room code for as long as the
      game lasts.
    </p>
    <div className="ask-answers">
      <button type="button" className="block block-primary" data-first onClick={onKeep}>
        Keep playing
      </button>
      <button type="button" className="block" onClick={onLeave}>
        Leave
      </button>
    </div>
  </Modal>
);

/** Asked before the desktop app closes. */
export const CloseApp = ({
  online,
  onClose,
  onStay,
}: {
  /** What closing means for the room, if this copy is in one. */
  online: 'host' | 'guest' | null;
  onClose: () => void;
  onStay: () => void;
}) => (
  <Modal title={`Quit ${GAME_TITLE}?`} className="ask" closeLabel={null} onClose={onStay}>
    <p>
      Are you sure? The game closes.
      {online === 'host' && ' The room closes for everyone.'}
      {online === 'guest' && ' You leave the room.'}
    </p>
    <div className="ask-answers">
      <button type="button" className="block block-primary" data-first onClick={onStay}>
        Stay
      </button>
      <button type="button" className="block" onClick={onClose}>
        Quit
      </button>
    </div>
  </Modal>
);
