import { PLAYER_NAMES } from './strings.ts';

/**
 * Who sits where on this screen, by seat. Against the computer it never changes. Online the names
 * are the players' own, and the colors go with the person, so that "the blue player" is the same
 * one on every screen.
 */
let names: readonly string[] = PLAYER_NAMES;
let colors: readonly number[] = [0, 1, 2, 3];

export const seatName = (seat: number): string => names[seat] ?? `Player ${seat + 1}`;
export const seatColor = (seat: number): number => colors[seat] ?? seat;

/** Seat 0 is the reader, who is always called "You". */
export const seatPlayers = (newNames: readonly string[], newColors: readonly number[]): void => {
  names = [PLAYER_NAMES[0], ...newNames.slice(1)];
  colors = newColors;
};

export const seatComputers = (): void => {
  names = PLAYER_NAMES;
  colors = [0, 1, 2, 3];
};
