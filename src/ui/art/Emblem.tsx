import type { PlayerId } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { EmblemShape } from './emblems.tsx';
import { Icon } from './Icon.tsx';

/** A player's painted wooden token: their color and their emblem. */
export const Emblem = ({ player, size = 28 }: { player: PlayerId; size?: number }) => {
  const { color, light, dark, ink, emblem } = playerStyle(player);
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
