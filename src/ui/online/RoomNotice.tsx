import { Modal } from '../components/Modal.tsx';
import type { RoomState } from './client.ts';
import type { RoomHost } from './host.ts';

/** Says when someone at an online table has lost their connection, and what can be done. */
export const RoomNotice = ({
  room: { status, room },
  host,
}: {
  room: RoomState;
  host: RoomHost | null;
}) => {
  if (status === 'lost')
    return (
      <p className="notice" role="alert">
        You lost the connection to the host. Trying again…
      </p>
    );
  return room?.seats.map((seat, id) =>
    seat.kind === 'person' && !seat.here ? (
      <div key={id} className="notice" role="alert">
        <p>
          {seat.name} lost the connection. If they stay away, a bot plays for them until they are
          back.
        </p>
        {host && (
          <button
            type="button"
            className="button button-small"
            // The host sits in seat 0 of the room, so its own turned seats are the room's.
            onClick={() => host.replace(id)}
          >
            Let a bot play now
          </button>
        )}
      </div>
    ) : null,
  );
};

/** The room is gone in the middle of a game. */
export const RoomEnded = ({ message, onLeave }: { message: string; onLeave: () => void }) => (
  <Modal title="The game has stopped" className="ask" closeLabel={null} onClose={onLeave}>
    <p>{message} The host can reopen it later and go on where you left off.</p>
    <div className="ask-answers">
      <button type="button" className="block block-primary" data-first onClick={onLeave}>
        Back to the start
      </button>
    </div>
  </Modal>
);
