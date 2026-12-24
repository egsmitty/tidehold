import { seatLook, type Look } from './seating.ts';

/** Without a computer choosing for them, the first four are used, in this order. */
export const COLORS = [
  'Red',
  'Ivory',
  'Blue',
  'Black',
  'Orange',
  'Green',
  'Purple',
  'Pink',
] as const;
export const EMBLEMS = [
  'anchor',
  'fish',
  'star',
  'shell',
  'crown',
  'moon',
  'bolt',
  'skull',
] as const;
export type EmblemName = (typeof EMBLEMS)[number];

export interface PlayerStyle {
  /** The color as a word, for labels and the log. */
  name: string;
  /** CSS colors; the values live in theme.css. `ink` is readable on `color`. */
  color: string;
  light: string;
  dark: string;
  ink: string;
  /** Shown wherever the color is, so that color is never the only signal. */
  emblem: EmblemName;
}

export const styleOf = ({ color, emblem }: Look): PlayerStyle => ({
  name: COLORS[color]!,
  color: `var(--player-${color})`,
  light: `var(--player-${color}-light)`,
  dark: `var(--player-${color}-dark)`,
  ink: `var(--player-${color}-ink)`,
  emblem: EMBLEMS[emblem]!,
});

export const playerStyle = (player: number): PlayerStyle => styleOf(seatLook(player));
