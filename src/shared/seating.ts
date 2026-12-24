import { PLAYER_NAMES } from './strings.ts';

/** How a player's pieces look: numbers into COLORS and EMBLEMS in playerStyle.ts. */
export interface Look {
  color: number;
  emblem: number;
}
export const LOOKS = 8;
const USUAL: readonly Look[] = [0, 1, 2, 3].map((i) => ({ color: i, emblem: i }));

/**
 * Who sits where on this screen, by seat. Against the computer it never changes. Online the names
 * and looks are the players' own and go with the person, so that "the blue player" is the same one
 * on every screen.
 */
let names: readonly string[] = PLAYER_NAMES;
let looks: readonly Look[] = USUAL;

export const seatName = (seat: number): string => names[seat] ?? `Player ${seat + 1}`;
export const seatLook = (seat: number): Look => looks[seat] ?? USUAL[seat % USUAL.length]!;

/** Seat 0 is the reader, who is always called "You". */
export const seatPlayers = (newNames: readonly string[], newLooks: readonly Look[]): void => {
  names = [PLAYER_NAMES[0], ...newNames.slice(1)];
  looks = newLooks;
};

export const seatComputers = (): void => {
  names = PLAYER_NAMES;
  looks = USUAL;
};
