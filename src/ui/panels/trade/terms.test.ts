import { describe, expect, it } from 'vitest';
import type { TradeReason } from '../../../bots/index.ts';
import { createGame, emptyCounts, getPlayerView } from '../../../engine/index.ts';
import type { ResourceCounts, TradeTerms } from '../../../engine/types.ts';
import type { GameSnapshot } from '../../game/controller.ts';
import { changesText, remarkFor, shortageText } from '../terms.ts';

const cards = (some: Partial<ResourceCounts>): ResourceCounts => ({ ...emptyCounts(), ...some });

describe('words about a trade', () => {
  it('says what the hand lacks', () => {
    const hand = cards({ wood: 1 });
    expect(shortageText(hand, cards({ wood: 1 }))).toBeNull();
    expect(shortageText(hand, cards({ sheep: 1 }))).toBe('You have no sheep.');
    expect(shortageText(hand, cards({ wood: 2, sheep: 1, rock: 1 }))).toBe(
      'You have no sheep or rock and only 1 wood.',
    );
  });

  it('says how a counter differs from the offer', () => {
    const offer = { iGive: cards({ wheat: 1 }), iGet: cards({ rock: 2 }) };
    const counter = { iGive: cards({ wheat: 2 }), iGet: cards({ rock: 1 }) };
    expect(changesText(offer, counter)).toBe('Give 1 more wheat. Get 1 less rock.');
    expect(changesText(offer, offer)).toBe('');
  });

  it('gives a stated reason, and stays vague when the reason could hide a missing card', () => {
    const { state } = createGame(
      {
        playerCount: 3,
        boardType: 'classic',
        targetPoints: 10,
        houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
      },
      'remarks',
    );
    state.players[1]!.hand = cards({ wood: 3 });
    const remark = (reason: TradeReason | null, want: ResourceCounts) => {
      const opponent = { level: 'easy', personality: 'balanced' } as const;
      const snapshot = {
        view: getPlayerView(state, 0),
        opponents: [null, opponent, opponent],
        tradeReasons: [null, reason, null],
      } as unknown as GameSnapshot;
      const terms: TradeTerms = { give: cards({ wheat: 1 }), want };
      return remarkFor({ kind: 'decline' }, 1, snapshot, terms);
    };
    expect(remark('trade:decline-supply-is-better', cards({ wood: 1 }))).toMatch(/supply/);
    const held = remark('trade:decline-not-interested', cards({ wood: 1 }));
    expect(remark('trade:decline-not-interested', cards({ rock: 1 }))).toBe(held);
    expect(remark(null, cards({ rock: 1 }))).toBe(remark(null, cards({ wood: 1 })));
  });
});
