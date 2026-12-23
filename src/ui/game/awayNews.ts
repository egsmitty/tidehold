import { RESOURCES, type GameEvent } from '../../engine/types.ts';
import { nameOf, type Part } from '../text/describe.ts';
import { HUMAN } from './controller.ts';

const isMyTurn = (event: GameEvent) => event.type === 'turnStarted' && event.player === HUMAN;

/**
 * What the others' turns did to you, told when your own turn starts: cards won and lost, and awards
 * that changed hands. Empty at any other time, or when nothing happened. Your own trades and
 * discards are left out, because you made those choices yourself.
 */
export const awayNews = (events: readonly GameEvent[]): { turn: number; items: Part[][] } => {
  const start = events.findLastIndex((event) => event.type === 'turnStarted');
  const mine = events[start];
  if (mine?.type !== 'turnStarted' || mine.player !== HUMAN) return { turn: 0, items: [] };
  const before = events.slice(0, start);
  const lastTurn = before.findLastIndex(isMyTurn);
  const left = before.findIndex((event, i) => i > lastTurn && event.type === 'turnStarted');
  const away = left < 0 ? [] : before.slice(left);

  const gained = new Map(RESOURCES.map((resource) => [resource, 0]));
  const losses: Part[][] = [];
  const awards = new Map<string, string>();
  for (const event of away) {
    if (event.type === 'produced')
      for (const resource of RESOURCES)
        gained.set(resource, gained.get(resource)! + event.gains[HUMAN]![resource]);
    else if (event.type === 'stole' && event.victim === HUMAN)
      losses.push([
        'robbed of ',
        event.resource ? { count: 1, resource: event.resource } : 'a card',
      ]);
    else if (event.type === 'monopolized' && event.taken[HUMAN]! > 0)
      losses.push([
        `${nameOf(event.player)} took `,
        { count: event.taken[HUMAN]!, resource: event.resource },
        ' with Monopoly',
      ]);
    else if (event.type === 'longestRoadChanged')
      awards.set(
        'road',
        event.holder === null
          ? 'nobody holds Longest Road now'
          : `${nameOf(event.holder)} took Longest Road`,
      );
    else if (event.type === 'largestArmyChanged')
      awards.set('army', `${nameOf(event.holder)} took Largest Army`);
  }
  const gains = RESOURCES.flatMap((resource): Part[][] => {
    const count = gained.get(resource)!;
    return count > 0 ? [['+', { count, resource }]] : [];
  });
  return { turn: mine.turn, items: [...gains, ...losses, ...[...awards.values()].map((a) => [a])] };
};
