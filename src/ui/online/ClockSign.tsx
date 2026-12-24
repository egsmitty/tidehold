import { useEffect, useState } from 'react';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import type { Sound } from '../sound/index.ts';
import { nameOf } from '../text/describe.ts';

const HURRY_S = 10;

const secondsTo = (end: number) => Math.max(0, Math.ceil((end - performance.now()) / 1000));

/** How long the player that everyone waits for still has. */
export const ClockSign = ({
  clock,
  sound,
}: {
  clock: NonNullable<GameSnapshot['clock']>;
  sound: Sound;
}) => {
  const { players, endsAt } = clock;
  const [seconds, setSeconds] = useState(() => secondsTo(endsAt));
  useEffect(() => {
    const look = () => setSeconds(secondsTo(endsAt));
    look();
    const timer = setInterval(look, 200);
    return () => clearInterval(timer);
  }, [endsAt]);
  const mine = players.includes(HUMAN);
  const hurry = seconds <= HURRY_S;
  useEffect(() => {
    if (mine && hurry) sound.play('turn');
  }, [mine, hurry, sound]);
  const who = mine ? 'Your time' : players.length > 1 ? 'Waiting' : nameOf(players[0]!);
  return (
    <div className="clock-sign" data-hurry={hurry} data-mine={mine} role="timer">
      <span>{who}</span>
      <b>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </b>
      {/* Read out once, not every second. */}
      {mine && hurry && (
        <span className="sr-only" role="alert">
          {HURRY_S} seconds left
        </span>
      )}
    </div>
  );
};
