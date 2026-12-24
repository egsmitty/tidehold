import { TURN_LIMIT_NAMES } from '../../shared/strings.ts';
import { Choice } from '../components/controls.tsx';
import { TURN_LIMITS, type TurnLimit } from './clock.ts';

const OPTIONS = TURN_LIMITS.map((value) => ({ value, label: TURN_LIMIT_NAMES[value] }));

/** How long a turn may take. The host's to choose, in the room and during a game. */
export const TurnLimitChoice = ({
  value,
  onChange,
}: {
  value: TurnLimit;
  onChange: (limit: TurnLimit) => void;
}) => <Choice legend="Turn timer" value={value} options={OPTIONS} onChange={onChange} />;
