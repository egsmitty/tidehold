import type { GameEvent, PlayerId, PlayerView, Resource } from '../../engine/types.ts';

/** A big moment: for a second it takes the whole screen, like a cut in a cartoon. */
export type Cut =
  | { kind: 'heist'; thief: PlayerId; victim: PlayerId; resource: Resource }
  | { kind: 'seven' }
  | { kind: 'knight'; player: PlayerId }
  | { kind: 'monopoly'; player: PlayerId; resource: Resource; count: number }
  | {
      kind: 'award';
      award: 'longestRoad' | 'largestArmy';
      holder: PlayerId;
      last: PlayerId | null;
    }
  | { kind: 'city'; player: PlayerId }
  | { kind: 'matchPoint'; player: PlayerId };

/** How long each is on screen, on the same scale as scene.ts. */
export const CUT_MS: Record<Cut['kind'], number> = {
  heist: 1500,
  seven: 750,
  knight: 750,
  monopoly: 950,
  award: 1050,
  city: 480,
  matchPoint: 950,
};

/** The first player whom this move brought within one point of winning, as everyone can see. */
export const newMatchPoint = (
  events: readonly GameEvent[],
  before: PlayerView,
  after: PlayerView,
): PlayerId | null => {
  if (events.some(({ type }) => type === 'gameWon')) return null;
  const close = after.config.targetPoints - 1;
  const player = after.players.findIndex(
    ({ visiblePoints }, id) => visiblePoints >= close && before.players[id]!.visiblePoints < close,
  );
  return player < 0 ? null : player;
};
