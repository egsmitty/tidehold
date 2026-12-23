export type EmblemName = 'anchor' | 'fish' | 'star' | 'shell';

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

const style = (player: number, name: string, emblem: EmblemName): PlayerStyle => ({
  name,
  color: `var(--player-${player})`,
  light: `var(--player-${player}-light)`,
  dark: `var(--player-${player}-dark)`,
  ink: `var(--player-${player}-ink)`,
  emblem,
});

/** Indexed by PlayerId. */
export const PLAYER_STYLES: readonly [PlayerStyle, PlayerStyle, PlayerStyle, PlayerStyle] = [
  style(0, 'Red', 'anchor'),
  style(1, 'Ivory', 'fish'),
  style(2, 'Blue', 'star'),
  style(3, 'Black', 'shell'),
];

export const playerStyle = (player: number): PlayerStyle => PLAYER_STYLES[player % 4]!;
