import { describe, expect, it } from 'vitest';
import { emptyCounts } from '../../engine/index.ts';
import type { GameEvent, ResourceCounts } from '../../engine/types.ts';
import { partsText } from '../text/describe.ts';
import { awayNews } from './awayNews.ts';

const turn = (player: number, number: number): GameEvent => ({
  type: 'turnStarted',
  player,
  turn: number,
});
const produced = (mine: Partial<ResourceCounts>): GameEvent => ({
  type: 'produced',
  gains: [{ ...emptyCounts(), ...mine }, emptyCounts()],
  short: [],
});
const news = (events: GameEvent[]) => awayNews(events).items.map(partsText).join(', ');

describe('news from the turns of others', () => {
  it('adds up what happened since your last turn ended', () => {
    const events: GameEvent[] = [
      turn(0, 1),
      produced({ sheep: 5 }),
      turn(1, 2),
      produced({ rock: 1, wood: 1 }),
      { type: 'stole', player: 1, victim: 0, resource: 'brick' },
      turn(2, 3),
      produced({ rock: 1 }),
      { type: 'longestRoadChanged', holder: 1 },
      { type: 'longestRoadChanged', holder: 2 },
      turn(0, 4),
    ];
    expect(news(events)).toBe('+1 wood, +2 rock, robbed of 1 brick, Tobias took Longest Road');
  });

  it('counts what a Monopoly took from you', () => {
    const monopoly: GameEvent = {
      type: 'monopolized',
      player: 1,
      resource: 'wheat',
      taken: [3, 0],
    };
    expect(news([turn(0, 1), turn(1, 2), monopoly, turn(0, 3)])).toBe(
      'Maren took 3 wheat with Monopoly',
    );
  });

  it('says nothing about a robbery between others, a quiet round, or during a turn of theirs', () => {
    const theirs: GameEvent = { type: 'stole', player: 1, victim: 2, resource: null };
    expect(news([turn(0, 1), turn(1, 2), theirs, produced({}), turn(0, 3)])).toBe('');
    expect(news([turn(0, 1), turn(1, 2), produced({ wood: 1 })])).toBe('');
    expect(news([])).toBe('');
  });
});
