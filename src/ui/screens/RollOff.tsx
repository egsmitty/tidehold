import type { GameEvent } from '../../engine/types.ts';
import { Emblem } from '../art/index.ts';
import { Modal } from '../components/Modal.tsx';
import { nameOf } from '../text/describe.ts';

/** Shows how the starting player was chosen, before the first settlement. */
export const RollOff = ({
  events,
  onBegin,
}: {
  events: readonly GameEvent[];
  onBegin: () => void;
}) => {
  const rollOff = events.find((event) => event.type === 'rollOff');
  if (!rollOff) return null;
  const { rolls, startingPlayer } = rollOff;
  return (
    <Modal
      title={startingPlayer === 0 ? 'You go first' : `${nameOf(startingPlayer)} goes first`}
      closeLabel="Start placing"
      className="roll-off"
      onClose={onBegin}
    >
      <ul>
        {(rolls[0] ?? []).map((_, player) => (
          <li key={player} className={player === startingPlayer ? 'is-winner' : undefined}>
            <Emblem player={player} size={34} />
            <b>{nameOf(player)}</b>
            <span className="roll-off-totals">
              {rolls.flatMap((round) => (round[player] ? [round[player]] : [])).join(', then ')}
            </span>
          </li>
        ))}
      </ul>
      <p>
        The highest roll starts. Everyone places a settlement and a road, then again in reverse.
      </p>
    </Modal>
  );
};
