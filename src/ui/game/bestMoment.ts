import { countCards } from '../../engine/index.ts';
import type { GameEvent } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { HUMAN } from './controller.ts';

/** The haul or award of a lost game that its player would like to remember, if there was one. */
export const bestMoment = (events: readonly GameEvent[]): string | null => {
  let best: { cards: number; text: string } | null = null;
  let award: string | null = null;
  let turn = 0;
  let roll = 0;
  const offer = (cards: number, text: string) => {
    if (cards > (best?.cards ?? 2)) best = { cards, text };
  };
  for (const event of events) {
    if (event.type === 'turnStarted') turn = event.turn;
    else if (event.type === 'rolled') roll = event.dice[0] + event.dice[1];
    else if (event.type === 'produced') {
      const cards = countCards(event.gains[HUMAN]!);
      offer(cards, `the ${roll} on turn ${turn} that brought you ${cards} cards`);
    } else if (event.type === 'monopolized' && event.player === HUMAN) {
      const cards = event.taken.reduce((sum, count) => sum + count, 0);
      const name = RESOURCE_NAMES[event.resource];
      offer(cards, `the Monopoly on turn ${turn} that won you ${cards} ${name}`);
    } else if (event.type === 'longestRoadChanged' && event.holder === HUMAN)
      award ??= `taking Longest Road on turn ${turn}`;
    else if (event.type === 'largestArmyChanged' && event.holder === HUMAN)
      award ??= `taking Largest Army on turn ${turn}`;
  }
  const text = (best as { text: string } | null)?.text ?? award;
  return text && `Your best moment: ${text}.`;
};
