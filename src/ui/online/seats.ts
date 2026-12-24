import type { Action, GameEvent, Phase, PlayerId, PlayerView } from '../../engine/types.ts';

/**
 * Every screen puts the person at it in seat 0. Online, several people do that at one table, so
 * each gets the game turned round until their own seat comes first. Turning it on by the number
 * of seats that are left brings everything back.
 */
export interface Turned {
  id(player: PlayerId): PlayerId;
  view(view: PlayerView): PlayerView;
  event(event: GameEvent): GameEvent;
  action(action: Action): Action;
  /** A list indexed by player. */
  list<T>(list: readonly T[]): T[];
}

/** Turns a table of `count` seats so that seat `first` becomes seat 0. */
export const turnTable = (first: PlayerId, count: number): Turned => {
  const id = (player: PlayerId): PlayerId => (player - first + count) % count;
  const maybe = (player: PlayerId | null) => (player === null ? null : id(player));
  const list = <T>(items: readonly T[]): T[] => items.map((_, i) => items[(i + first) % count]!);

  const phase = (old: Phase): Phase => {
    switch (old.kind) {
      case 'discarding':
        return { ...old, owed: list(old.owed) };
      case 'stealing':
        return { ...old, victims: old.victims.map(id).sort((a, b) => a - b) };
      case 'tradePending':
        return {
          ...old,
          offerer: id(old.offerer),
          responses: list(old.responses),
          marketQueue: old.marketQueue?.map(id) ?? null,
        };
      case 'marketDay':
        return { ...old, queue: old.queue.map(id) };
      case 'gameOver':
        return { ...old, winner: id(old.winner) };
      default:
        return old;
    }
  };

  return {
    id,
    list,
    view: (view) => ({
      ...view,
      viewer: id(view.viewer),
      players: list(view.players),
      buildings: view.buildings.map((b) => b && { ...b, player: id(b.player) }),
      roads: view.roads.map(maybe),
      phase: phase(view.phase),
      startingPlayer: id(view.startingPlayer),
      activePlayer: id(view.activePlayer),
      longestRoad: maybe(view.longestRoad),
      largestArmy: maybe(view.largestArmy),
    }),
    event: (event) => {
      switch (event.type) {
        case 'rollOff':
          return {
            ...event,
            rolls: event.rolls.map((round) => list(round)),
            startingPlayer: id(event.startingPlayer),
          };
        case 'produced':
          return { ...event, gains: list(event.gains) };
        case 'monopolized':
          return { ...event, player: id(event.player), taken: list(event.taken) };
        case 'stole':
          return { ...event, player: id(event.player), victim: id(event.victim) };
        case 'traded':
          return { ...event, player: id(event.player), partner: id(event.partner) };
        case 'longestRoadChanged':
          return { ...event, holder: maybe(event.holder) };
        case 'largestArmyChanged':
          return { ...event, holder: id(event.holder) };
        case 'gameWon':
          return { ...event, winner: id(event.winner), points: list(event.points) };
        case 'eventDeckShuffled':
        case 'marketOpened':
        case 'marketClosed':
          return event;
        default:
          return { ...event, player: id(event.player) };
      }
    },
    action: (action) => {
      const player = id(action.player);
      if (action.type === 'steal') return { ...action, player, victim: id(action.victim) };
      if (action.type === 'completeTrade')
        return { ...action, player, partner: id(action.partner) };
      return { ...action, player };
    },
  };
};
