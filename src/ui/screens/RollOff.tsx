import { useEffect, useMemo, useRef, useState } from 'react';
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

/** Between one player's dice and the next, at the slowest part of the show. */
const GAP_MS = 125;
/** A tie changes what happens next, so it stays up long enough to read. */
const TIE_MS = 1900;
/** Four pairs at once are quicker to follow than four in a row, and nobody has a move yet. */
const BRISK = 0.9;

type Throw = { player: PlayerId; dice: [number, number] };
const throwsIn = (dice: RollOffEvent['rolls'][number]): Throw[] =>
  dice.flatMap((pair, player) => (pair ? [{ player, dice: pair }] : []));
const totalOf = ([a, b]: readonly [number, number]) => a + b;

/** Who has to roll again after this round, and why. */
const tieText = (tied: readonly PlayerId[], total: number) => {
  const names = tied.map((player, i) => (i === 0 ? nameOf(player) : nameInside(player)));
  return `${joinWords(names)} tied on ${total}. ${tied.includes(HUMAN) ? 'Roll again.' : 'They roll again.'}`;
};

/**
 * Everyone rolls for who goes first. The engine decided the result when the game was made; this
 * only reveals it, one round at a time, and must not show anything ahead of the dice.
 */
export const RollOff = ({
  events,
  pace: gamePace,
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
  const pace = gamePace * BRISK;
  const { rolls, startingPlayer } = events.find((event) => event.type === 'rollOff')!;
  const [round, setRound] = useState(0);
  const [rolling, setRolling] = useState(false);
  /** How many of this round's pairs have been thrown, and how many have come to rest. */
  const [thrown, setThrown] = useState(0);
  const [landed, setLanded] = useState(0);
  const foot = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);

  const over = round === rolls.length;
  const throws = useMemo(() => (over ? [] : throwsIn(rolls[round]!)), [over, rolls, round]);
  const myThrow = throws.some(({ player }) => player === HUMAN);
  const waiting = over || (myThrow && !rolling);

  const roll = () => {
    // The button goes away while the dice move, so the focus waits on the line above it.
    caption.current?.focus();
    setRolling(true);
  };
  const skip = () => {
    setRolling(false);
    setRound(rolls.length);
  };

  useEffect(() => {
    if (!rolling) return;
    const length = still ? STILL_DICE_MS : DICE_MS;
    const timers = throws.flatMap((_, i) => [
      setTimeout(
        () => {
          sound.play('dice', still ? 0 : pace);
          setThrown(i + 1);
        },
        i * GAP_MS * pace,
      ),
      setTimeout(() => setLanded(i + 1), (i * GAP_MS + length) * pace),
    ]);
    return () => timers.forEach(clearTimeout);
  }, [rolling, throws, still, pace, sound]);

  // Once the last pair lies still, the next round begins, or the winner is known.
  if (rolling && landed === throws.length) {
    setRolling(false);
    setThrown(0);
    setLanded(0);
    setRound(round + 1);
  }

  useEffect(() => {
    if (over || myThrow || rolling) return;
    const timer = setTimeout(() => setRolling(true), TIE_MS * pace);
    return () => clearTimeout(timer);
  }, [over, myThrow, rolling, pace]);

  useEffect(() => {
    if (!waiting) return;
    const active = document.activeElement;
    if (active === caption.current || active === document.body)
      foot.current?.querySelector('button')?.focus();
  }, [waiting]);

  const winner = startingPlayer === HUMAN ? 'You go first' : `${nameOf(startingPlayer)} goes first`;
  const status = (() => {
    if (over) return `${winner}. Everyone places a settlement and a road, then again in reverse.`;
    if (rolling) return round === 0 ? 'Everyone rolls.' : 'Rolling again.';
    if (round === 0) return 'The highest roll goes first.';
    const [first] = throws;
    const before = rolls.slice(0, round).findLast((dice) => dice[first!.player]);
    return tieText(
      throws.map(({ player }) => player),
      totalOf(before![first!.player]!),
    );
  })();

  const seat = (player: PlayerId) => {
    const place = throws.findIndex((t) => t.player === player);
    const pairs = rolls
      .slice(0, place >= 0 && place < landed ? round + 1 : round)
      .flatMap((dice) => dice[player] ?? []);
    const totals = pairs.flatMap((value, i) => (i % 2 ? [pairs[i - 1]! + value] : []));
    // In a new round the earlier total makes way for the dice to come.
    const hidden = pairs.length === 0 || (rolling && place >= landed);
    const dice = hidden ? [1, 1] : pairs.slice(-2);
    const state = over ? player === startingPlayer && 'is-winner' : place < 0 && 'is-out';
    return (
      <li key={player} className={state || undefined}>
        <Emblem player={player} size={44} />
        <b className="roller-name">{nameOf(player)}</b>
        <DicePair dice={[dice[0]!, dice[1]!]} hidden={hidden} anchor={`roll-off-${player}`} />
        <p className="roller-earlier">
          {hidden && totals.length > 0 && `Tied on ${totals.at(-1)}`}
          {!hidden && totals.length > 1 && totals.join(', then ')}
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
      <div className="roll-table" data-count={rolls[0]!.length}>
        {pace > 0 &&
          throws.slice(0, thrown).map((toss, i) => (
            <div key={`${round}-${toss.player}`} className="roll-lane" data-lane={toss.player}>
              {i >= landed && (
                <ThrownDice
                  toss={{ id: i, ...toss }}
                  target={`roll-off-${toss.player}`}
                  pace={pace}
                  still={still}
                />
              )}
            </div>
          ))}
      </div>
      <div className="roll-foot" ref={foot}>
        <p ref={caption} role="status" tabIndex={-1}>
          {status}
        </p>
        {waiting && (
          <ActionButton
            first
            className="button button-primary button-big button-wide"
            onClick={over ? onBegin : roll}
          >
            {over ? 'Start placing' : round > 0 ? 'Roll again' : 'Roll for first'}
          </ActionButton>
        )}
      </div>
    </Modal>
  );
};
