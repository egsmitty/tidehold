import { applyAction, nextFloat } from '../engine/index.ts';
import type { Action } from '../engine/index.ts';
import { createCardCounter } from './counting.ts';
import { chooseDiscard } from './discard.ts';
import { explain, handPlan } from './evaluate.ts';
import { scoreSettlements, scoreSetupRoads } from './opening.ts';
import { readPosition } from './position.ts';
import type { Position, Profile } from './position.ts';
import { cardsOwed } from './random.ts';
import { scoreHexes, stealValue } from './robber.ts';
import { chooseOffer, respond, settle } from './trading.ts';
import type { TradeDecision } from './trading.ts';
import { knightBeforeRolling, scoreActions } from './turn.ts';
import type { Scored } from './turn.ts';
import type { Bot, BotDecision, BotInput } from './types.ts';

/** The highest score, with the profile's noise added. Ties go to the first listed. */
const pickBest = (scored: Scored[], { profile, rng }: Position): Action => {
  let best: Action | null = null;
  let bestValue = -Infinity;
  for (const { action, value } of scored) {
    const noisy = value + (profile.noise > 0 ? (nextFloat(rng) - 0.5) * 2 * profile.noise : 0);
    if (best === null || noisy > bestValue) {
      best = action;
      bestValue = noisy;
    }
  }
  if (!best) throw new Error('No action to choose from');
  return best;
};

/** An action, with the reason first when it is part of a trade. */
interface Choice {
  action: Action;
  trade?: TradeDecision<unknown>;
}

const chooseInActions = (position: Position): Choice => {
  const { me } = position;
  // Listing "end the turn" first means anything else has to be strictly better.
  const scored = scoreActions(position).sort(
    (a, b) => Number(b.action.type === 'endTurn') - Number(a.action.type === 'endTurn'),
  );
  const best = pickBest(scored, position);
  // Asking costs nothing, so ask first if the answer could beat what we would do otherwise.
  if (best.type !== 'buildSettlement' && best.type !== 'buildCity') {
    const improvement = scored.find(({ action }) => action === best)!.value - scored[0]!.value;
    const offer = chooseOffer(position);
    if (offer && (best.type === 'supplyTrade' || offer.mine > improvement)) {
      return { action: { player: me, type: 'offerTrade', terms: offer.choice }, trade: offer };
    }
  }
  return { action: best };
};

const choose = (position: Position): Choice => {
  const { input, me, state } = position;
  const { legal } = input;
  switch (state.phase.kind) {
    case 'setupSettlement':
      return { action: pickBest(scoreSettlements(position), position) };
    case 'setupRoad':
      return { action: pickBest(scoreSetupRoads(position), position) };
    case 'beforeRoll':
      return { action: knightBeforeRolling(position)?.action ?? { player: me, type: 'roll' } };
    case 'discarding': {
      const cards = chooseDiscard(position, cardsOwed(input));
      return { action: { player: me, type: 'discard', cards } };
    }
    case 'movingRobber': {
      const hexes = legal.flatMap((a) => (a.type === 'moveRobber' ? [a.hex] : []));
      const scored = scoreHexes(position, hexes).map(({ hex, value }): Scored => ({
        action: { player: me, type: 'moveRobber', hex },
        value,
      }));
      return { action: pickBest(scored, position) };
    }
    case 'stealing': {
      const plan = handPlan(state, me);
      const scored = legal.flatMap((action): Scored[] =>
        action.type === 'steal'
          ? [{ action, value: stealValue(position, action.victim, plan) }]
          : [],
      );
      return { action: pickBest(scored, position) };
    }
    case 'actions':
      return chooseInActions(position);
    case 'roadBuilding':
      return { action: pickBest(scoreActions(position), position) };
    case 'tradePending': {
      if (state.phase.offerer === me) {
        const trade = settle(position);
        return { action: trade.choice, trade };
      }
      const trade = respond(position);
      return { action: { player: me, type: 'respondTrade', response: trade.choice }, trade };
    }
    case 'marketDay': {
      const offer = chooseOffer(position);
      if (!offer) return { action: { player: me, type: 'passMarket' } };
      return { action: { player: me, type: 'offerTrade', terms: offer.choice }, trade: offer };
    }
    case 'gameOver':
      throw new Error('The game is over');
  }
};

/** What these bring is luck, or somebody else's business, so there is nothing yet to explain. */
const UNFORESEEABLE: Action['type'][] = ['roll', 'buyDevCard', 'steal', 'endTurn'];

/** The breakdown of the position our action leads to, or of this one if that can't be foreseen. */
export const explainAction = ({ state, me, weights }: Position, action: Action) => {
  const result = UNFORESEEABLE.includes(action.type) ? null : applyAction(state, action);
  return explain(result?.ok ? result.state : state, me, weights);
};

/** A bot that judges moves with the hand-built evaluation. The profile sets how well. */
export const createHeuristicBot = (profile: Profile): Bot => {
  const counter = createCardCounter();
  return {
    decide(input: BotInput): BotDecision {
      const position = readPosition(input, profile, counter);
      const { action, trade } = choose(position);
      const breakdown = explainAction(position, action);
      if (!trade) return { action, explanation: breakdown };
      return {
        action,
        explanation: [
          { label: trade.reason, value: 0 },
          { label: 'What the trade is worth to me', value: trade.mine },
          { label: 'What it is worth to them', value: trade.theirs },
          ...breakdown,
        ],
      };
    },
  };
};
