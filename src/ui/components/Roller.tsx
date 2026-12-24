import type { PlayerId } from '../../engine/types.ts';
import { Emblem } from '../art/index.ts';
import { DicePair } from '../motion/Dice.tsx';
import { nameOf } from '../text/describe.ts';

/** One player's place in the roll-off, with their dice once those lie still. */
export const Roller = ({
  player,
  dice,
  state,
  note,
}: {
  player: PlayerId;
  /** null until they have thrown. */
  dice: readonly [number, number] | null;
  state?: 'is-winner' | 'is-out' | 'is-next' | undefined;
  note: string;
}) => (
  <li className={state}>
    <Emblem player={player} size={44} />
    <b className="roller-name">{nameOf(player)}</b>
    <DicePair
      dice={dice ? [dice[0], dice[1]] : [1, 1]}
      hidden={dice === null}
      anchor={`roll-off-${player}`}
    />
    <p className="roller-earlier">{note}</p>
  </li>
);
