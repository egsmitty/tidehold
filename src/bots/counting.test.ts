import { describe, expect, it } from 'vitest';
import { emptyCounts, getPlayerView, RESOURCES } from '../engine/index.ts';
import type { GameEvent, GameState, PlayerId, ResourceCounts } from '../engine/index.ts';
import { cards, emptyIsland, give, giveCards } from '../engine/testkit.ts';
import { countFromSizes, createCardCounter, unseenDevCards } from './counting.ts';

const gains = (...hands: Partial<ResourceCounts>[]): GameEvent => ({
  type: 'produced',
  gains: Array.from({ length: 4 }, (_, i) => cards(hands[i] ?? {})),
  short: [],
});
const hiddenSteal = (player: PlayerId, victim: PlayerId): GameEvent => ({
  type: 'stole',
  player,
  victim,
  resource: null,
});

/** Player 0 watches; `hands` are what players really hold after the events. */
const count = (hands: Partial<ResourceCounts>[], ...events: GameEvent[]) => {
  const state = emptyIsland();
  hands.forEach((hand, player) => give(state, player, hand));
  return createCardCounter().count(getPlayerView(state, 0), events);
};
const list = (hand: Partial<ResourceCounts>) => RESOURCES.map((r) => cards(hand)[r]);

describe('card counting', () => {
  it('follows every public change exactly', () => {
    const result = count(
      [{ sheep: 1 }, { rock: 1, sheep: 1 }, { wood: 1 }],
      gains({ wood: 1 }, { wood: 4, brick: 1, wheat: 3, rock: 4, sheep: 2 }, {}),
      { type: 'builtRoad', player: 1, edge: 0, free: false },
      { type: 'builtRoad', player: 1, edge: 1, free: true },
      { type: 'builtCity', player: 1, vertex: 0 },
      { type: 'discarded', player: 1, cards: cards({ wood: 3, wheat: 1 }) },
      {
        type: 'traded',
        player: 0,
        partner: 1,
        terms: { give: cards({ wood: 1 }), want: cards({ sheep: 1 }) },
      },
      { type: 'stole', player: 2, victim: 1, resource: 'wood' },
    );
    expect(result.expected[1]).toEqual(list({ rock: 1, sheep: 1 }));
    expect(result.likely[2]).toEqual(list({ wood: 1 }));
  });

  it('treats a hidden steal as uncertain, in proportion to the hand', () => {
    const result = count(
      [{}, { wood: 2, rock: 1 }, { wood: 1 }],
      gains({}, { wood: 3, rock: 1 }),
      hiddenSteal(2, 1),
    );
    expect(result.chanceOfHolding(2, 0, 1)).toBeCloseTo(0.75);
    expect(result.chanceOfHolding(2, 4, 1)).toBeCloseTo(0.25);
    expect(result.expected[1]![0]).toBeCloseTo(2.25);
  });

  it('settles a steal when a later build shows what was held', () => {
    const result = count(
      [{}, { wood: 3 }],
      gains({}, { wood: 3, wheat: 2, rock: 3 }, { rock: 1 }),
      // Player 2 takes a card, yet player 1 can still afford a city, so it was wood...
      hiddenSteal(2, 1),
      { type: 'builtCity', player: 1, vertex: 0 },
      // ...and here player 2 spends it with the rest of a road.
      gains({}, { wood: 1 }, { brick: 1 }),
      { type: 'builtRoad', player: 2, edge: 0, free: false },
      { type: 'discarded', player: 2, cards: cards({ rock: 1 }) },
    );
    expect(result.expected[1]).toEqual(list({ wood: 3 }));
    expect(result.expected[2]).toEqual(list({}));
  });

  it('learns from Monopoly and from offers', () => {
    const stolen = [gains({}, { wood: 1, rock: 1 }), hiddenSteal(2, 1)];
    const offer: GameEvent = {
      type: 'tradeOffered',
      player: 2,
      terms: { give: cards({ rock: 1 }), want: cards({ wood: 1 }) },
    };
    expect(count([{}, { wood: 1 }, { rock: 1 }], ...stolen, offer).chanceOfHolding(2, 4, 1)).toBe(
      1,
    );

    const monopoly: GameEvent = {
      type: 'monopolized',
      player: 0,
      resource: 'wood',
      taken: [0, 0, 1, 0],
    };
    expect(count([{ wood: 1 }, { rock: 1 }], ...stolen, monopoly).expected[1]).toEqual(
      list({ rock: 1 }),
    );
  });

  it('continues from the last count without changing the answer', () => {
    const state = emptyIsland();
    give(state, 1, { wood: 2, rock: 1 });
    give(state, 2, { wood: 1 });
    const history = [gains({}, { wood: 3, rock: 1 }), hiddenSteal(2, 1)];
    const counter = createCardCounter();
    const before = emptyIsland();
    give(before, 1, { wood: 3, rock: 1 });
    counter.count(getPlayerView(before, 0), history.slice(0, 1));
    const view = getPlayerView(state, 0);
    expect(counter.count(view, history).expected).toEqual(
      createCardCounter().count(view, history).expected,
    );
  });

  it('samples hands that match every public total', () => {
    const state = emptyIsland();
    give(state, 0, { wheat: 2 });
    give(state, 1, { wood: 2, rock: 1 });
    give(state, 2, { wood: 1, sheep: 2 });
    const view = getPlayerView(state, 0);
    const counted = createCardCounter().count(view, [
      gains({ wheat: 2 }, { wood: 3, rock: 1 }, { sheep: 2 }),
      hiddenSteal(2, 1),
    ]);
    const rng = { state: 5 };
    const seen = new Set<string>();
    for (const source of [counted, countFromSizes(view)]) {
      for (let i = 0; i < 50; i++) {
        const hands = source.sample(rng);
        if (source === counted) seen.add(String(hands[2]));
        expect(hands[0]).toEqual(list({ wheat: 2 }));
        hands.forEach((hand, player) =>
          expect(hand.reduce((a, b) => a + b, 0)).toBe(view.players[player]!.handCount),
        );
        RESOURCES.forEach((r, i) =>
          expect(hands.reduce((sum, hand) => sum + hand[i]!, 0)).toBe(19 - view.supply[r]),
        );
        // Callers may change what they are given.
        hands[1]!.fill(99);
      }
    }
    expect(seen.size).toBe(2);
  });

  it('falls back to hand sizes when the history does not fit', () => {
    const state: GameState = emptyIsland();
    give(state, 1, { wood: 2 });
    const { expected } = createCardCounter().count(getPlayerView(state, 0), []);
    expect(expected[1]).toEqual(list({ wood: 2 }));
    expect(expected[2]).toEqual(Object.values(emptyCounts()));
  });

  it('knows which development cards are still unseen', () => {
    const state = emptyIsland();
    giveCards(state, 0, { knight: 2, monopoly: 1 });
    giveCards(state, 1, { victoryPoint: 2 });
    state.players[2]!.playedDevCards.knight = 3;
    expect(unseenDevCards(getPlayerView(state, 0))).toEqual({
      knight: 9,
      victoryPoint: 5,
      roadBuilder: 2,
      harvest: 2,
      monopoly: 1,
    });
  });
});
