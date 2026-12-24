import { describe, expect, it } from 'vitest';
import { createBoard, emptyCounts } from '../../engine/index.ts';
import type { GameEvent } from '../../engine/types.ts';
import { cardsText, describeEvents, partsText } from './describe.ts';

const board = createBoard(
  {
    playerCount: 3,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  'x',
);
const textOf = (events: GameEvent[]) => describeEvents(events, board, 3).map((line) => line.text);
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

  it('tells an open request and its prices apart from an offer', () => {
    const terms = { give: emptyCounts(), want: { ...emptyCounts(), rock: 1 } };
    const price = { give: { ...emptyCounts(), wheat: 2 }, want: terms.want };
    expect(
      textOf([
        { type: 'tradeOffered', player: 0, terms },
        { type: 'tradeResponded', player: 1, response: { kind: 'counter', terms: price } },
        { type: 'tradeCancelled', player: 0 },
        { type: 'tradeOffered', player: 0, terms: price },
        { type: 'tradeResponded', player: 1, response: { kind: 'counter', terms: price } },
      ]),
    ).toEqual([
      'You asked for 1 rock.',
      'Maren would give 1 rock for 2 wheat.',
      'You withdrew the request.',
      'You offered 2 wheat for 1 rock.',
      'Maren countered: 1 rock for 2 wheat.',
    ]);
  });

  it('joins refusals and drops the withdrawal that follows them', () => {
    expect(textOf([decline(1), decline(0), { type: 'tradeCancelled', player: 2 }])).toEqual([
      'Maren and you declined.',
    ]);
    expect(textOf([{ type: 'tradeCancelled', player: 2 }])).toEqual(['Tobias withdrew the offer.']);
  });

  it('says that an offer was withdrawn when somebody had not refused it', () => {
    const accept: GameEvent = { type: 'tradeResponded', player: 1, response: { kind: 'accept' } };
    const withdraw: GameEvent = { type: 'tradeCancelled', player: 0 };
    expect(textOf([accept, decline(2), withdraw])).toEqual([
      'Maren accepted the offer.',
      'Tobias declined.',
      'You withdrew the offer.',
    ]);
    expect(textOf([decline(1), withdraw])).toEqual(['Maren declined.', 'You withdrew the offer.']);
  });

  it('leaves out the name under its own heading, and keeps it for everyone else', () => {
    const lines = describeEvents(
      [
        { type: 'turnStarted', player: 1, turn: 9 },
        { type: 'rolled', player: 1, dice: [3, 5] },
        { type: 'stole', player: 1, victim: 2, resource: null },
        { type: 'discarded', player: 2, cards: { ...emptyCounts(), wood: 2, rock: 1 } },
      ],
      board,
      3,
    );
    expect(lines.map(({ parts }) => partsText(parts))).toEqual([
      '',
      'Rolled 8.',
      'Stole a card from Tobias.',
      'Tobias discarded 2 wood and 1 rock.',
    ]);
    expect(lines.map(({ text }) => text)[1]).toBe('Maren rolled 8.');
  });

  it('folds an offer that everyone declined into one quiet line', () => {
    const terms = { give: { ...emptyCounts(), wood: 1 }, want: { ...emptyCounts(), rock: 1 } };
    const offer: GameEvent = { type: 'tradeOffered', player: 1, terms };
    const withdraw: GameEvent = { type: 'tradeCancelled', player: 1 };
    const counter: GameEvent = {
      type: 'tradeResponded',
      player: 2,
      response: { kind: 'counter', terms },
    };
    const folded = describeEvents([offer, decline(0), decline(2), withdraw], board, 3);
    expect(folded.map(({ text, muted }) => [text, muted])).toEqual([
      ['Maren offered 1 wood for 1 rock. Everyone declined.', true],
    ]);
    // Somebody who haggled first did more than decline.
    expect(textOf([offer, counter, decline(0), decline(2), withdraw])).toHaveLength(3);
  });
});
