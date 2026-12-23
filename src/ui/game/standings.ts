import { DEV_DECK } from '../../engine/index.ts';
import type { PlayerId, PlayerPublicInfo, PointBreakdown } from '../../engine/types.ts';
import { HUMAN } from './controller.ts';

export interface Standing {
  player: PlayerId;
  /** The points that are known, and the most it could be with unplayed cards that stay secret. */
  points: number;
  most: number;
  /** 1 for the winner. The two differ when secret cards could change the order. */
  bestPlace: number;
  worstPlace: number;
  /** Shares the place with someone for certain. */
  tied: boolean;
}

/**
 * Where everyone finished, as far as the human may know: only the winner turns over their Victory
 * Point cards. The winner comes first, then the others by known points.
 */
export const standings = (
  points: PointBreakdown[],
  winner: PlayerId,
  players: PlayerPublicInfo[],
): Standing[] => {
  const seen = points.reduce((sum, { victoryCards }) => sum + victoryCards, 0);
  const unseen = DEV_DECK.victoryPoint - seen;
  const ranges = points.map(({ total }, player) => {
    const secret = player === winner || player === HUMAN ? 0 : players[player]!.devCount;
    return { player, points: total, most: total + Math.min(secret, unseen) };
  });
  return ranges
    .map((mine): Standing => {
      if (mine.player === winner) return { ...mine, bestPlace: 1, worstPlace: 1, tied: false };
      const others = ranges.filter(({ player }) => player !== winner && player !== mine.player);
      return {
        ...mine,
        bestPlace: 2 + others.filter((other) => other.points > mine.most).length,
        worstPlace: 2 + others.filter((other) => other.most > mine.points).length,
        tied:
          mine.points === mine.most &&
          others.some((other) => other.points === mine.points && other.most === mine.points),
      };
    })
    .sort((a, b) => a.bestPlace - b.bestPlace || b.points - a.points || a.player - b.player);
};
