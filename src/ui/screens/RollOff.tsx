import { useEffect, useState } from 'react';
import type { GameEvent, PlayerId } from '../../engine/types.ts';
import { Emblem } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { Modal } from '../components/Modal.tsx';
import { HUMAN } from '../game/controller.ts';
import { DicePair, ThrownDice } from '../motion/Dice.tsx';
import { DICE_MS, STILL_DICE_MS } from '../motion/scene.ts';
import type { Sound } from '../sound/index.ts';
import { joinWords, nameInside, nameOf } from '../text/describe.ts';

type RollOffEvent = Extract<GameEvent, { type: 'rollOff' }>;

const GAP_MS = 350;
/** A tie changes what happens next, so it stays up long enough to read. */
const TIE_MS = 1900;

const throwsOf = (rolls: RollOffEvent['rolls']) =>
  rolls.flatMap((dice, round) =>
    dice.flatMap((pair, player) => (pair ? [{ round, player, dice: pair }] : [])),
  );
type Throw = ReturnType<typeof throwsOf>[number];

const totalOf = ({ dice }: Throw) => dice[0] + dice[1];

const tieText = (rolls: RollOffEvent['rolls'], thrown: readonly Throw[], round: number) => {
  const tied = rolls[round]!.flatMap((pair, player) => (pair ? [player] : []));
  const total = totalOf(thrown.findLast((t) => t.player === tied[0])!);
  const names = tied.map((player, i) => (i === 0 ? nameOf(player) : nameInside(player)));
  return `${joinWords(names)} tied on ${total}. ${tied.includes(HUMAN) ? 'Roll again.' : 'They roll again.'}`;
};

/**
 * Everyone rolls for who goes first. The engine decided the result when the game was made; this
 * only reveals it, one throw at a time, and must not show anything ahead of the dice.
 */
export const RollOff = ({
  events,
  pace,
  still,
  sound,
  onBegin,
}: {
  events: readonly GameEvent[];
  pace: number;
  still: boolean;
  sound: Sound;
  onBegin: () => void;
}) => {
  const { rolls, startingPlayer } = events.find((event) => event.type === 'rollOff')!;
  const throws = throwsOf(rolls);
  const [landed, setLanded] = useState(0);
  const [flying, setFlying] = useState(false);

  const next = throws[landed];
  const over = next === undefined;
  const round = next?.round ?? rolls.length - 1;
  const newRound = !over && landed > 0 && throws[landed - 1]!.round !== round;
  const myThrow = !flying && next?.player === HUMAN;
  const shown = throws.slice(0, landed);

  const roll = () => {
    sound.play('dice', still ? 0 : pace);
    setFlying(true);
  };
  const skip = () => {
    setFlying(false);
    setLanded(throws.length);
  };

  useEffect(() => {
    if (over || myThrow) return;
    const [length, run] = flying
      ? [
          still ? STILL_DICE_MS : DICE_MS,
          () => {
            setFlying(false);
            setLanded(landed + 1);
          },
        ]
      : [
          newRound ? TIE_MS : GAP_MS,
          () => {
            sound.play('dice', still ? 0 : pace);
            setFlying(true);
          },
        ];
    const timer = setTimeout(run, length * pace);
    return () => clearTimeout(timer);
  }, [over, myThrow, flying, landed, newRound, still, pace, sound]);

  const winner = startingPlayer === HUMAN ? 'You go first' : `${nameOf(startingPlayer)} goes first`;
  const status = (() => {
    if (over) return `${winner}. Everyone places a settlement and a road, then again in reverse.`;
    if (flying) return `${nameOf(next.player)} ${next.player === HUMAN ? 'roll' : 'rolls'}.`;
    if (newRound) return tieText(rolls, shown, round);
    const last = shown.at(-1);
    return last
      ? `${nameOf(last.player)} rolled ${totalOf(last)}.`
      : 'The highest roll goes first.';
  })();

  const seat = (player: PlayerId) => {
    const mine = shown.filter((t) => t.player === player);
    const rolling = rolls[round]![player] !== null;
    // In a new round the earlier total makes way for the dice to come.
    const current = mine.findLast((t) => t.round === round || !rolling);
    const earlier = mine.filter((t) => t !== current).map(totalOf);
    const state = over
      ? player === startingPlayer && 'is-winner'
      : !rolling
        ? 'is-out'
        : next.player === player && 'is-next';
    return (
      <li key={player} className={state || undefined}>
        <Emblem player={player} size={44} />
        <b className="roller-name">{nameOf(player)}</b>
        <DicePair dice={current?.dice ?? [1, 1]} hidden={!current} anchor={`roll-off-${player}`} />
        <p className="roller-earlier">
          {earlier.length > 0 && `Tied on ${earlier.join(', then ')}`}
        </p>
      </li>
    );
  };

  return (
    <Modal
      title={over ? winner : 'Who goes first?'}
      closeLabel={over ? null : 'Skip'}
      className="roll-off"
      onClose={over ? onBegin : skip}
    >
      <ul className={rolls[0]!.length === 3 ? 'rollers rollers-3' : 'rollers'}>
        {rolls[0]!.map((_, player) => seat(player))}
      </ul>
      <div className="roll-table">
        <p role="status">{status}</p>
        {flying && pace > 0 && (
          <ThrownDice
            key={landed}
            toss={{ id: landed, player: next!.player, dice: next!.dice }}
            target={`roll-off-${next!.player}`}
            pace={pace}
            still={still}
          />
        )}
      </div>
      {/* One button throughout, so that the keyboard focus never falls off the page. */}
      <ActionButton
        first
        className="button button-primary button-big button-wide"
        reason={over || myThrow ? null : 'The others are rolling.'}
        onClick={over ? onBegin : roll}
      >
        {over ? 'Start placing' : landed > 0 && myThrow ? 'Roll again' : 'Roll for first'}
      </ActionButton>
    </Modal>
  );
};
