import type { GameEvent, PlayerId } from '../../engine/types.ts';
import { SHUFFLE_MS, TITLE_MS } from '../motion/shuffle.ts';
import { PACE } from '../motion/stage.ts';
import type { Speed } from '../game/settings.ts';

export type RollOffEvent = Extract<GameEvent, { type: 'rollOff' }>;

export interface Throw {
  player: PlayerId;
  dice: [number, number];
  round: number;
}

/**
 * The roll-off, one throw after the other. Everyone at the table must get the same order, so it
 * starts with the host, whose seat has another number on every screen.
 */
export const throwsOf = ({ rolls }: RollOffEvent, host: PlayerId): Throw[] =>
  rolls.flatMap((dice, round) =>
    dice.flatMap((_, i) => {
      const player = (host + i) % dice.length;
      const pair = dice[player];
      return pair ? [{ player, dice: pair, round }] : [];
    }),
  );

/** How long the winner stays on the screen before the game starts by itself. */
export const winnerMs = (speed: Speed): number => (speed === 'instant' ? 800 : 3500);

/** From the last dice at rest to the first move, for someone who clicks nothing away. */
export const openingMs = (speed: Speed): number =>
  winnerMs(speed) + ((SHUFFLE_MS + TITLE_MS) * PACE[speed]) / PACE.medium;
