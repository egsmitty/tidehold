import { describe, expect, it } from 'vitest';
import { createBoard, emptyCounts } from '../../engine/index.ts';
import type { GameEvent } from '../../engine/types.ts';
import { cardsText, describeEvents } from './describe.ts';

const board = createBoard(
  {
    playerCount: 3,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
  },
  'x',
);
const textOf = (events: GameEvent[]) => describeEvents(events, board).map((line) => line.text);
const decline = (player: number): GameEvent => ({
  type: 'tradeResponded',
  player,
  response: { kind: 'decline' },
});

describe('log sentences', () => {
  it('lists cards the way people say them', () => {
    expect(cardsText({ ...emptyCounts(), wood: 1, wheat: 2, rock: 3 })).toBe(
      '1 wood, 2 wheat and 3 rock',
    );
    expect(cardsText(emptyCounts())).toBe('nothing');
  });

  it('does not reveal a stolen card it was not told about', () => {
    expect(textOf([{ type: 'stole', player: 1, victim: 2, resource: null }])).toEqual([
      'Maren stole a card from Tobias.',
    ]);
    expect(textOf([{ type: 'stole', player: 1, victim: 0, resource: 'rock' }])).toEqual([
      'Maren stole 1 rock from you.',
    ]);
  });

  it('joins refusals and drops the withdrawal that follows them', () => {
    expect(textOf([decline(1), decline(0), { type: 'tradeCancelled', player: 2 }])).toEqual([
      'Maren and you declined.',
    ]);
    expect(textOf([{ type: 'tradeCancelled', player: 2 }])).toEqual(['Tobias withdrew the offer.']);
  });
});
