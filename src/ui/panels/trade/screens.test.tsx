import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TRADE_REASONS, type TradeReason } from '../../../bots/index.ts';
import { createGame, emptyCounts, getPlayerView } from '../../../engine/index.ts';
import type { ResourceCounts } from '../../../engine/types.ts';
import type { GameController, GameSnapshot } from '../../game/controller.ts';
import type { Reasons } from '../../game/reasons.ts';
import { Tray } from '../../screens/Tray.tsx';
import { Incoming } from './Incoming.tsx';

const cards = (some: Partial<ResourceCounts>): ResourceCounts => ({ ...emptyCounts(), ...some });
const nothing = () => undefined;

const snapshotWith = (tradeReasons: (TradeReason | null)[]): GameSnapshot => {
  const { state } = createGame(
    {
      playerCount: 3,
      boardType: 'classic',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
    },
    'screens',
  );
  const opponent = { level: 'medium', personality: 'balanced' } as const;
  return {
    view: getPlayerView(state, 0),
    opponents: [null, opponent, opponent],
    tradeReasons,
  } as unknown as GameSnapshot;
};

describe('the trade window and the hand', () => {
  it('shows the same incoming offer whatever the bot is after', () => {
    const show = (reason: TradeReason | null) =>
      renderToStaticMarkup(
        <Incoming
          snapshot={snapshotWith([null, reason, null])}
          controller={{ whyNot: () => null } as unknown as GameController}
          act={nothing}
          terms={{ iGive: cards({ wood: 1 }), iGet: cards({ rock: 1 }) }}
          offerer={1}
          onCounter={nothing}
        />,
      );
    for (const reason of TRADE_REASONS) expect(show(reason)).toBe(show(null));
  });

  it('pushes no answer when the trade would cost you a building', () => {
    const show = (hand: ResourceCounts) => {
      const snapshot = snapshotWith([null, null, null]);
      const own = { ...snapshot.view.own, hand };
      return renderToStaticMarkup(
        <Incoming
          snapshot={{ ...snapshot, view: { ...snapshot.view, own } }}
          controller={{ whyNot: () => null } as unknown as GameController}
          act={nothing}
          terms={{ iGive: cards({ wood: 1 }), iGet: cards({ rock: 1 }) }}
          offerer={1}
          onCounter={nothing}
        />,
      );
    };
    expect(show(cards({ wood: 2, brick: 1 }))).toContain('button-primary');
    const costly = show(cards({ wood: 1, brick: 1 }));
    expect(costly).toContain('You could no longer pay for a road.');
    expect(costly).not.toContain('button-primary');
  });

  it('never counts below zero while a card is still on its way to the hand', () => {
    const snapshot = snapshotWith([null, null, null]);
    const arrived = cards({ brick: 1 });
    const reasons = { build: {}, card: {} } as unknown as Reasons;
    const markup = renderToStaticMarkup(
      <Tray
        snapshot={snapshot}
        view={{ ...snapshot.view, own: { ...snapshot.view.own, hand: emptyCounts() } }}
        turnOf={0}
        turnMoving={false}
        tempo={0}
        reasons={reasons}
        tool="trade"
        pick={{
          hand: arrived,
          taken: cards({ brick: 1 }),
          label: String,
          reason: () => null,
          pick: nothing,
        }}
        onRoll={nothing}
        onEndTurn={nothing}
        onTool={nothing}
        onBuyCard={nothing}
        noTrades={false}
        onNoTrades={nothing}
        onInspect={nothing}
      />,
    );
    const counts = [...markup.matchAll(/slot-count"><b[^>]*>(-?\d+)/g)].map((match) => match[1]);
    expect(counts).toEqual(['0', '0', '0', '0', '0']);
  });
});
