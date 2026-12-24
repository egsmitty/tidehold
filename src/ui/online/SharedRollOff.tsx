import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameEvent } from '../../engine/types.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { Modal } from '../components/Modal.tsx';
import { Roller } from '../components/Roller.tsx';
import { HUMAN } from '../game/controller.ts';
import { ThrownDice } from '../motion/Dice.tsx';
import { DICE_MS, STILL_DICE_MS } from '../motion/scene.ts';
import type { Sound } from '../sound/index.ts';
import { firstText, nameOf, tieText } from '../text/describe.ts';
import type { RoomInfo } from './protocol.ts';
import { throwsOf, winnerMs } from './rollOff.ts';

/**
 * Who goes first, among people: one after the other rolls their own dice, and everyone watches.
 * The host says how many throws have been made; this shows them as they come.
 */
export const SharedRollOff = ({
  events,
  room,
  thrown,
  pace,
  still,
  sound,
  onThrow,
  onBegin,
}: {
  events: readonly GameEvent[];
  room: RoomInfo;
  thrown: number;
  pace: number;
  still: boolean;
  sound: Sound;
  onThrow: () => void;
  onBegin: () => void;
}) => {
  const event = events.find(({ type }) => type === 'rollOff') as Parameters<typeof throwsOf>[0];
  const throws = useMemo(() => throwsOf(event, room.host), [event, room.host]);
  /** Throws that lie still. Someone who comes back does not watch the old ones again. */
  const [landed, setLanded] = useState(thrown);
  /** The throw this player has already asked for. */
  const [asked, setAsked] = useState(-1);
  const caption = useRef<HTMLParagraphElement>(null);
  const foot = useRef<HTMLDivElement>(null);

  const rolling = landed < thrown;
  const over = landed >= throws.length;
  /** In the air, or the next to be thrown. */
  const current = throws[landed];
  const myTurn = !rolling && current?.player === HUMAN && asked !== landed;
  const hasButton = over || myTurn;

  useEffect(() => {
    if (!rolling) return;
    sound.play('dice', still ? 0 : pace);
    const timer = setTimeout(() => setLanded(landed + 1), (still ? STILL_DICE_MS : DICE_MS) * pace);
    return () => clearTimeout(timer);
  }, [rolling, landed, still, pace, sound]);

  useEffect(() => {
    if (!over) return;
    const timer = setTimeout(onBegin, winnerMs(room.speed));
    return () => clearTimeout(timer);
  }, [over, onBegin, room.speed]);

  useEffect(() => {
    if (hasButton) foot.current?.querySelector('button')?.focus();
  }, [hasButton]);

  const roll = () => {
    caption.current?.focus();
    setAsked(landed);
    onThrow();
  };

  const round = current?.round ?? 0;
  const inRound = throws.filter((t) => t.round === round).map(({ player }) => player);
  const before = throws.slice(0, landed);
  const status = (() => {
    if (!current)
      return `${firstText(event.startingPlayer)}. Everyone places a settlement and a road, then again in reverse.`;
    const mine = current.player === HUMAN;
    if (rolling) return mine ? 'You roll…' : `${nameOf(current.player)} rolls…`;
    const tied = before.findLast((t) => t.round < round && inRound.includes(t.player));
    const tie = tied ? `${tieText(inRound, tied.dice[0] + tied.dice[1])} ` : '';
    const start = landed === 0 ? 'The highest roll goes first. ' : tie;
    return `${start}${mine ? 'It’s your turn to roll!' : `Waiting for ${nameOf(current.player)} to roll.`}`;
  })();

  return (
    <Modal
      title={over ? firstText(event.startingPlayer) : 'Who goes first?'}
      closeLabel={null}
      className="roll-off"
      // Nobody can leave the table before everyone has rolled.
      onClose={over ? onBegin : () => undefined}
    >
      <ul className={room.seats.length === 3 ? 'rollers rollers-3' : 'rollers'}>
        {room.seats.map((_, player) => {
          const mine = before.filter((t) => t.player === player);
          const last = mine.at(-1);
          const isIn = over || inRound.includes(player);
          const open = !over && isIn && last?.round !== round;
          const totals = mine.map(({ dice }) => dice[0] + dice[1]);
          const state = over
            ? player === event.startingPlayer && 'is-winner'
            : !isIn
              ? 'is-out'
              : current?.player === player && 'is-next';
          return (
            <Roller
              key={player}
              player={player}
              dice={open ? null : (last?.dice ?? null)}
              state={state || undefined}
              note={
                open
                  ? totals.length > 0
                    ? `Tied on ${totals.at(-1)}`
                    : ''
                  : `Rolled ${totals.join(', then ')}`
              }
            />
          );
        })}
      </ul>
      <div className="roll-table" data-count="1">
        <div className="roll-lane">
          {rolling && current && pace > 0 && (
            <ThrownDice
              key={landed}
              toss={{ id: landed, player: current.player, dice: current.dice }}
              target={`roll-off-${current.player}`}
              pace={pace}
              still={still}
            />
          )}
        </div>
      </div>
      <div className="roll-foot" ref={foot}>
        <p ref={caption} role="status" tabIndex={-1}>
          {status}
        </p>
        {hasButton && (
          <ActionButton
            first
            className="button button-primary button-big button-wide"
            onClick={over ? onBegin : roll}
          >
            {over ? 'Start placing' : 'Roll your dice'}
          </ActionButton>
        )}
      </div>
    </Modal>
  );
};
