import { describe, expect, it } from 'vitest';
import { type TradeTerms, getLegalActions, playersToAct } from './index.ts';
import { cards, emptyIsland, give, refused, run } from './testkit.ts';

const WOOD_FOR_ROCK: TradeTerms = { give: cards({ wood: 1 }), want: cards({ rock: 1 }) };
const offer = (terms: TradeTerms) => ({ player: 0, type: 'offerTrade', terms }) as const;
const answer = (player: number, kind: 'accept' | 'decline') =>
  ({ player, type: 'respondTrade', response: { kind } }) as const;
const counter = (player: number, terms: TradeTerms) =>
  ({ player, type: 'respondTrade', response: { kind: 'counter', terms } }) as const;
const complete = (partner: number, player = 0) =>
  ({ player, type: 'completeTrade', partner }) as const;

const table = () => {
  const state = emptyIsland();
  give(state, 0, { wood: 2 });
  give(state, 1, { rock: 1, brick: 1 });
  give(state, 2, { rock: 2 });
  return state;
};

describe('trading with players', () => {
  it('lets the active player pick which acceptance to complete', () => {
    const agreed = run(
      table(),
      offer(WOOD_FOR_ROCK),
      answer(1, 'accept'),
      answer(2, 'accept'),
      answer(3, 'decline'),
    ).state;
    expect(refused(agreed, complete(3))).toMatch(/not agreed/);
    const after = run(agreed, complete(2)).state;
    expect(after.players[0]!.hand).toEqual(cards({ wood: 1, rock: 1 }));
    expect(after.players[2]!.hand).toEqual(cards({ wood: 1, rock: 1 }));
    expect(after.players[1]!.hand).toEqual(cards({ rock: 1, brick: 1 }));
    expect(after.phase).toEqual({ kind: 'actions' });
  });

  it('supports counters, checked against both hands', () => {
    const twoWood = { give: cards({ wood: 2 }), want: cards({ rock: 1 }) };
    const greedy = { give: cards({ sheep: 1 }), want: cards({ rock: 1 }) };
    const pending = run(table(), offer(WOOD_FOR_ROCK), counter(1, twoWood), counter(2, greedy));
    expect(refused(pending.state, complete(2))).toMatch(/do not have/);
    const after = run(pending.state, complete(1)).state;
    expect(after.players[0]!.hand).toEqual(cards({ rock: 1 }));
    expect(after.players[1]!.hand).toEqual(cards({ wood: 2, brick: 1 }));
  });

  it('answers an open request with prices, and never with a gift', () => {
    const open = { give: cards({}), want: cards({ rock: 1 }) };
    const pending = run(table(), offer(open)).state;
    expect(refused(pending, answer(1, 'accept'))).toMatch(/what you want/);
    expect(getLegalActions(pending, 1)).toEqual([answer(1, 'decline')]);
    expect(refused(pending, counter(1, open))).toMatch(/at least one/);

    const price = { give: cards({ wood: 1 }), want: cards({ rock: 1 }) };
    const priced = run(pending, counter(1, price)).state;
    expect(refused(priced, complete(2))).toMatch(/not agreed/);
    const after = run(priced, complete(1)).state;
    expect(after.players[0]!.hand.rock).toBe(1);
    expect(after.players[1]!.hand.wood).toBe(1);
  });

  it('refuses gifts, the same resource on both sides, and cards not held', () => {
    const state = table();
    const empty = cards({});
    expect(refused(state, offer({ give: cards({ wood: 1 }), want: empty }))).toMatch(
      /at least one/,
    );
    expect(refused(state, offer({ give: empty, want: empty }))).toMatch(/at least one/);
    expect(
      refused(state, offer({ give: cards({ wood: 2 }), want: cards({ wood: 1, rock: 1 }) })),
    ).toMatch(/both sides/);
    expect(refused(state, offer({ give: cards({ wood: 3 }), want: cards({ rock: 1 }) }))).toMatch(
      /do not have/,
    );
    expect(
      refused(state, offer({ give: cards({ wood: -1, brick: 2 }), want: cards({ rock: 1 }) })),
    ).toMatch(/valid/);
    const pending = run(state, offer(WOOD_FOR_ROCK)).state;
    expect(refused(pending, answer(3, 'accept'))).toMatch(/do not have/);
    expect(
      refused(pending, counter(1, { give: cards({ wood: 1 }), want: cards({ rock: 2 }) })),
    ).toMatch(/do not have/);
    expect(refused(pending, counter(1, { give: cards({ wood: 1 }), want: empty }))).toMatch(
      /at least one/,
    );
  });

  it('refuses trades between two players who are not active', () => {
    const state = table();
    expect(refused(state, { ...offer(WOOD_FOR_ROCK), player: 1 })).toMatch(/not your turn/);
    const pending = run(state, offer(WOOD_FOR_ROCK), answer(1, 'accept')).state;
    expect(refused(pending, complete(1, 2))).toBeTruthy();
    expect(
      refused(
        { ...state, activePlayer: 0 },
        { player: 1, type: 'supplyTrade', give: 'rock', want: 'wood' },
      ),
    ).toMatch(/not your turn/);
  });

  it('waits for each answer once, and can be cancelled early', () => {
    const pending = run(table(), offer(WOOD_FOR_ROCK), answer(2, 'accept')).state;
    expect(playersToAct(pending.phase, 0)).toEqual([1, 3]);
    expect(refused(pending, answer(2, 'decline'))).toBeTruthy();
    const cancelled = run(pending, { player: 0, type: 'cancelTrade' }).state;
    expect(cancelled.phase).toEqual({ kind: 'actions' });
    expect(cancelled.players).toEqual(table().players);
    const answered = run(pending, answer(1, 'decline'), answer(3, 'decline')).state;
    expect(playersToAct(answered.phase, 0)).toEqual([0]);
  });
});
