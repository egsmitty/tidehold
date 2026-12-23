import { countCards, HEXES, RESOURCES } from '../engine/index.ts';
import type { GameState, HexId, PlayerId } from '../engine/index.ts';
import { evaluate, handPlan, handValue } from './evaluate.ts';
import type { HandPlan } from './evaluate.ts';
import type { Position } from './position.ts';

/** What losing a random card costs the victim, before counting how close they are to winning. */
const CARD_LOSS = 0.8;

const publicPoints = (position: Position, player: PlayerId): number => {
  const { visiblePoints, devCount } = position.input.view.players[player]!;
  return visiblePoints + devCount * 0.2;
};

/** Taking a card helps most when it is one we need, and hurts most when it comes from the leader. */
export const stealValue = (position: Position, victim: PlayerId, plan: HandPlan): number => {
  const { count, state, me, weights } = position;
  const size = position.input.view.players[victim]!.handCount;
  if (size === 0) return 0;
  const hand = { ...state.players[me]!.hand };
  const before = handValue(hand, plan, weights);
  let gain = 0;
  RESOURCES.forEach((r, i) => {
    const chance = count.expected[victim]![i]! / size;
    if (chance <= 0) return;
    hand[r]++;
    gain += chance * (handValue(hand, plan, weights) - before);
    hand[r]--;
  });
  const threat = publicPoints(position, victim) / state.config.targetPoints;
  return gain + CARD_LOSS * 2 * threat;
};

/** The value of moving the robber to `hex`, including the best theft it allows. */
const scoreHex = (position: Position, state: GameState, hex: HexId, plan: HandPlan): number => {
  const { me, weights } = position;
  const home = state.robber;
  state.robber = hex;
  let score = evaluate(state, me, weights);
  state.robber = home;

  let steal = 0;
  for (const v of HEXES[hex]!.vertices) {
    const owner = state.buildings[v]?.player;
    if (owner === undefined || owner === me || countCards(state.players[owner]!.hand) === 0)
      continue;
    steal = Math.max(steal, stealValue(position, owner, plan));
  }
  score += steal;
  return score;
};

export const scoreHexes = (
  position: Position,
  hexes: HexId[],
  state = position.state,
): { hex: HexId; value: number }[] => {
  const plan = handPlan(state, position.me);
  return hexes.map((hex) => ({ hex, value: scoreHex(position, state, hex, plan) }));
};
