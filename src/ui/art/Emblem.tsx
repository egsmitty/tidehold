import type { PlayerId } from '../../engine/types.ts';
import { styleOf } from '../../shared/playerStyle.ts';
import { seatLook, type Look } from '../../shared/seating.ts';
import { EmblemShape } from './emblems.tsx';
import { Icon } from './Icon.tsx';

/** A painted wooden token with a color and an emblem. */
export const Token = ({ look, size = 28 }: { look: Look; size?: number }) => {
  const { color, light, dark, ink, emblem } = styleOf(look);
  return (
    <Icon size={size} box={36}>
      <circle cx="18" cy="19.5" r="16" fill={dark} />
      <circle cx="18" cy="16.8" r="16" fill={color} />
      <circle cx="18" cy="16.8" r="14.7" fill="none" stroke={light} strokeWidth="1.6" />
      <g transform="translate(7.8 6.6) scale(0.85)">
        <EmblemShape name={emblem} fill={ink} />
      </g>
    </Icon>
  );
};

/** The token of a player at this table. */
export const Emblem = ({ player, size }: { player: PlayerId; size?: number }) => (
  <Token look={seatLook(player)} {...(size !== undefined && { size })} />
);
