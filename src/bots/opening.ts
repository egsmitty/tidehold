import { applyInPlace, cloneState, VERTICES } from '../engine/index.ts';
import type { Action, GameState, PlayerId, VertexId } from '../engine/index.ts';
import { boardInfo } from './boardInfo.ts';
import { evaluate } from './evaluate.ts';
import type { Position } from './position.ts';

/** How many first picks to follow through to the second settlement. */
const SHORTLIST = 12;
/** A corner two roads away is worth about this share of its value when choosing where to start. */
const GROWTH_SHARE = 0.2;

const isOpen = ({ buildings }: GameState, v: VertexId): boolean =>
  !buildings[v] && VERTICES[v]!.neighbors.every((n) => !buildings[n]);

const place = (state: GameState, player: PlayerId, v: VertexId): void => {
  state.buildings[v] = { player, kind: 'settlement' };
};

/** The best free corner exactly two roads away: somewhere for the first road to lead. */
const roomToGrow = (state: GameState, from: VertexId, spotValue: Float64Array): number => {
  let best = 0;
  for (const next of VERTICES[from]!.neighbors) {
    for (const v of VERTICES[next]!.neighbors) {
      if (v !== from && isOpen(state, v)) best = Math.max(best, spotValue[v]!);
    }
  }
  return best;
};

/** Plays out the opponents' next `picks` settlements, each taking the best corner left. */
const opponentsPick = (state: GameState, me: PlayerId, picks: number): void => {
  const { spotValue } = boardInfo(state.board);
  const count = state.players.length;
  for (let i = 0; i < picks; i++) {
    let best = -1;
    for (let v = 0; v < VERTICES.length; v++) {
      if (isOpen(state, v) && (best < 0 || spotValue[v]! > spotValue[best]!)) best = v;
    }
    if (best >= 0) place(state, (me + 1 + (i % (count - 1))) % count, best);
  }
};

const scoreSpot = (state: GameState, position: Position, v: VertexId): number => {
  const { me, weights } = position;
  const { spotValue } = boardInfo(state.board);
  const before = state.buildings[v]!;
  place(state, me, v);
  const score = evaluate(state, me, weights) + GROWTH_SHARE * roomToGrow(state, v, spotValue);
  state.buildings[v] = before;
  return score;
};

/**
 * Scores every corner. For the first settlement the score is for the pair: what the opponents
 * will probably take is removed before looking for the best partner.
 */
export const scoreSettlements = (position: Position): { action: Action; value: number }[] => {
  const { input, me, state, profile } = position;
  const count = state.players.length;
  const spots = input.legal
    .flatMap((action) => (action.type === 'buildSettlement' ? [action] : []))
    .map((action) => ({ action, value: scoreSpot(state, position, action.vertex) }))
    .sort((a, b) => b.value - a.value);

  const isFirst = state.setupPlaced < count;
  if (!isFirst || !profile.plansOpening) return spots;

  const picksBetween = 2 * (count - 1 - state.setupPlaced);
  return spots.slice(0, SHORTLIST).map(({ action }) => {
    const ahead = cloneState(state);
    place(ahead, me, action.vertex);
    opponentsPick(ahead, me, picksBetween);
    let best = -Infinity;
    for (let v = 0; v < VERTICES.length; v++) {
      if (isOpen(ahead, v)) best = Math.max(best, scoreSpot(ahead, position, v));
    }
    const growth = roomToGrow(ahead, action.vertex, boardInfo(state.board).spotValue);
    return { action, value: best + GROWTH_SHARE * growth };
  });
};

/** Scores each direction for the free road, ignoring corners that will be gone by then. */
export const scoreSetupRoads = (position: Position): { action: Action; value: number }[] => {
  const { input, me, state, weights } = position;
  const settled = 2 * state.players.length - state.setupPlaced;
  return input.legal.map((action) => {
    const after = cloneState(state);
    applyInPlace(after, action);
    opponentsPick(after, me, settled);
    return { action, value: evaluate(after, me, weights) };
  });
};
