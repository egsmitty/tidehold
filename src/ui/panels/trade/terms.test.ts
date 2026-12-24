import { describe, expect, it } from 'vitest';
import { createBot, type TradeReason } from '../../../bots/index.ts';
import {
  createGame,
  emptyCounts,
  getLegalActions,
  getPlayerView,
  seedToState,
} from '../../../engine/index.ts';
import {
  RESOURCES,
  type GameState,
  type ResourceCounts,
  type TradeTerms,
} from '../../../engine/types.ts';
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

  it('never lets a refusal tell whether the bot holds the cards', () => {
    const { state } = createGame(
      {
        playerCount: 3,
        boardType: 'classic',
        targetPoints: 10,
        houseRules: {
          friendlyRobber: false,
          eventDeck: false,
          marketDay: false,
          tradeFirst: false,
        },
      },
      'remarks',
    );
    // The bot's real decision and the real remark, for the same table with different hidden hands.
    const refusal = (hand: ResourceCounts, terms: TradeTerms) => {
      const own = { ...state.players[1]!, hand };
      const table: GameState = {
        ...state,
        activePlayer: 0,
        phase: {
          kind: 'tradePending',
          offerer: 0,
          terms,
          responses: [null, null, null],
          marketQueue: null,
        },
        players: state.players.map((player, id) => (id === 1 ? own : player)),
      };
      const { action, explanation } = createBot('medium').decide({
        view: getPlayerView(table, 1),
        history: [],
        legal: getLegalActions(table, 1),
        rng: { state: seedToState('remarks') },
        budget: { iterations: 1 },
      });
      if (action.type !== 'respondTrade' || action.response.kind !== 'decline') return null;
      const opponent = { level: 'medium', personality: 'balanced' } as const;
      const snapshot = {
        view: getPlayerView(table, 0),
        opponents: [null, opponent, opponent],
        tradeReasons: [null, explanation![0]!.label as TradeReason, null],
      } as unknown as GameSnapshot;
      return remarkFor(action.response, 1, snapshot, terms);
    };
    let compared = 0;
    for (const asked of RESOURCES)
      for (const offered of RESOURCES) {
        if (asked === offered) continue;
        for (const give of [emptyCounts(), cards({ [offered]: 1 })]) {
          const terms = { give, want: cards({ [asked]: 1 }) };
          const holding = refusal(cards({ [asked]: 3 }), terms);
          const lacking = refusal(cards({ [offered]: 3 }), terms);
          expect(lacking).not.toBeNull();
          if (holding === null) continue;
          expect(holding).toBe(lacking);
          compared++;
        }
      }
    expect(compared).toBeGreaterThan(0);
  });

  it('does not guess at a reason that a bot did not give', () => {
    const { state } = createGame(
      {
        playerCount: 3,
        boardType: 'classic',
        targetPoints: 10,
        houseRules: {
          friendlyRobber: false,
          eventDeck: false,
          marketDay: false,
          tradeFirst: false,
        },
      },
      'remarks',
    );
    const view = getPlayerView(state, 0);
    const opponent = { level: 'medium', personality: 'balanced' } as const;
    const refusalAt = (visiblePoints: number) => {
      const players = view.players.map((player, id) =>
        id === 0 ? { ...player, visiblePoints } : { ...player, handCount: 5 },
      );
      const snapshot = {
        view: { ...view, players },
        opponents: [null, opponent, opponent],
        tradeReasons: [null, null, null],
      } as unknown as GameSnapshot;
      const terms = { give: cards({ wood: 1 }), want: cards({ rock: 1 }) };
      return remarkFor({ kind: 'decline' }, 1, snapshot, terms);
    };
    expect(refusalAt(8)).toBe(refusalAt(2));
  });
});
