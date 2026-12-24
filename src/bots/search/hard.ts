import type { Action } from '../../engine/index.ts';
import { createCardCounter } from '../counting.ts';
import { createHeuristicBot, explainAction } from '../heuristic.ts';
import { scoreSettlements, scoreSetupRoads } from '../opening.ts';
import { type Position, type Profile, readPosition } from '../position.ts';
import { scoreHexes } from '../robber.ts';
import { type Scored, scoreActions } from '../turn.ts';
import type { Bot, BotDecision, BotInput } from '../types.ts';
import type { Weights } from '../weights.ts';
import { OUTLOOK } from './outlook.ts';
import { comparePlayouts } from './sampling.ts';

export interface SearchOptions {
  /** How many of the evaluation's favorite moves to search. */
  width: number;
  turns: number;
  /** Turns to play on when choosing where to start. */
  openingTurns: number;
  spread: number;
  overrule: number;
  outlook: Weights;
  /** Phases to search; the rest are left to the heuristics. */
  phases: string[];
}

/**
 * Playouts per decision, in the benchmark and in the browser alike. More of them help little, and
 * opponents would take longer over their turns.
 */
export const HARD_ITERATIONS = 300;

export const SEARCH: SearchOptions = {
  width: 6,
  turns: 16,
  openingTurns: 16,
  spread: 10,
  overrule: 1,
  outlook: OUTLOOK,
  phases: [
    'setupSettlement',
    'setupRoad',
    'beforeRoll',
    'movingRobber',
    'stealing',
    'roadBuilding',
    'actions',
  ],
};

/** Moves worth searching in this phase, best first by the plain evaluation. */
const shortlist = (position: Position, width: number): Action[] => {
  const { input, me, state } = position;
  const top = (scored: Scored[]) =>
    scored
      .sort((a, b) => b.value - a.value)
      .slice(0, width)
      .map(({ action }) => action);

  switch (state.phase.kind) {
    case 'setupSettlement':
      return top(scoreSettlements(position));
    case 'setupRoad':
      return top(scoreSetupRoads(position));
    case 'beforeRoll':
      return input.legal.filter((a) => a.type === 'roll' || a.type === 'playKnight');
    case 'movingRobber': {
      const hexes = input.legal.flatMap((a) => (a.type === 'moveRobber' ? [a.hex] : []));
      return top(
        scoreHexes(position, hexes).map(({ hex, value }) => ({
          action: { player: me, type: 'moveRobber', hex },
          value,
        })),
      );
    }
    case 'stealing':
      return input.legal;
    case 'roadBuilding':
      return top(scoreActions(position));
    case 'actions': {
      const moves = top(scoreActions(position));
      const endTurn: Action = { player: me, type: 'endTurn' };
      return moves.some((a) => a.type === 'endTurn') ? moves : [...moves, endTurn];
    }
    default:
      return [];
  }
};

/**
 * Starts from the move the plain evaluation likes, then plays the alternatives forward and changes
 * its mind only on evidence. Trades and discards are left to the evaluation.
 */
export const createSearchBot = (profile: Profile, options: SearchOptions = SEARCH): Bot => {
  const heuristic = createHeuristicBot(profile);
  const counter = createCardCounter();
  return {
    decide(input: BotInput): BotDecision {
      const instinct = heuristic.decide(input);
      if (input.legal.length < 2) return instinct;
      const position = readPosition(input, profile, counter);
      const { phase } = position.state;
      if (!options.phases.includes(phase.kind)) return instinct;
      // An offer costs nothing to make, so what the search weighs up is the move without it.
      const offering = instinct.action.type === 'offerTrade';
      const moves = shortlist(position, options.width);
      const usual = offering ? moves[0] : instinct.action;
      if (!usual) return instinct;
      const others = moves.filter((move) => JSON.stringify(move) !== JSON.stringify(usual));
      if (others.length === 0) return instinct;

      const action = comparePlayouts(position, [usual, ...others], input.rng, {
        turns: input.view.turn === 0 ? options.openingTurns : options.turns,
        spread: options.spread,
        overrule: options.overrule,
        outlook: options.outlook,
      });

      // Ask the table before ending the turn or paying the supply's price.
      const settling = action.type === 'endTurn' || action.type === 'supplyTrade';
      if (offering && settling) return instinct;
      const alternatives = [usual, ...others].filter((move) => move !== action).slice(0, 2);
      return { action, explanation: explainAction(position, action), alternatives };
    },
  };
};
