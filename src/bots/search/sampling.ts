/**
 * Search by playouts: guess the hidden cards, play each candidate move forward a few turns, and
 * keep the move that leaves us best placed on average.
 *
 * Every candidate faces the same guesses and the same dice in each round, so what is compared is
 * the moves and not their luck. Moves that are clearly behind are dropped, which leaves more of
 * the budget for the close calls.
 */
import { type Action, type Rng, applyInPlace, cloneState, nextInt } from '../../engine/index.ts';
import { weightsFor } from '../evaluate.ts';
import type { Weights } from '../weights.ts';
import type { Position } from '../position.ts';
import { guessState } from './guess.ts';
import { playOut, winChance } from './playout.ts';

export interface SamplingOptions {
  /** Turns to play on, counting every player's. */
  turns: number;
  spread: number;
  /** Standard errors by which a move must beat our instinct to replace it. */
  overrule: number;
  /** Judges the position each playout reaches. */
  outlook: Weights;
}

/** Rounds before any move may be dropped, and how many standard errors behind it must be. */
const MIN_ROUNDS = 6;
const CLEARLY_BEHIND = 2;

export const comparePlayouts = (
  position: Position,
  moves: Action[],
  rng: Rng,
  { turns, spread, overrule, outlook }: SamplingOptions,
): Action => {
  const { me } = position;
  const { iterations, deadline } = position.input.budget;
  const results = moves.map(() => [] as number[]);
  let racing = moves.map((_, i) => i);

  for (let used = 0; racing.length > 1 && used + racing.length <= iterations;) {
    if (deadline?.()) break;
    const world = guessState(position, rng);
    const luck = nextInt(rng, 2 ** 32);
    // Fixed before the move, so that ending the turn is not judged a turn later than the rest.
    const last = world.turn + turns;
    for (const i of racing) {
      const state = cloneState(world);
      state.rng = luck;
      const error = applyInPlace(state, moves[i]!);
      if (error) throw new Error(`Searched an illegal move: ${error.message}`);
      playOut(state, last);
      results[i]!.push(winChance(state, me, weightsFor(state, outlook), spread));
      used++;
    }
    if (results[racing[0]!]!.length >= MIN_ROUNDS) racing = dropLosers(racing, results);
  }
  // Our instinct comes first in `moves`, and is only overruled on clear evidence.
  let choice = 0;
  let strongest = overrule;
  results.forEach((result, i) => {
    if (i === 0 || result.length < MIN_ROUNDS) return;
    const { gap, error } = compare(result, results[0]!);
    if (error > 0 && gap / error > strongest) {
      strongest = gap / error;
      choice = i;
    }
  });
  return moves[choice]!;
};

/** How much better `a` did than `b` in the rounds both played, with its standard error. */
const compare = (a: number[], b: number[]): { gap: number; error: number } => {
  const gaps = a.slice(0, b.length).map((value, round) => value - b[round]!);
  const gap = mean(gaps);
  return { gap, error: Math.sqrt(mean(gaps.map((g) => (g - gap) ** 2)) / gaps.length) };
};

const mean = (values: number[]): number =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

/** Drops moves clearly behind the current best. The instinct stays, as the yardstick. */
const dropLosers = (racing: number[], results: number[][]): number[] => {
  const best = racing.reduce((a, b) => (mean(results[b]!) > mean(results[a]!) ? b : a));
  return racing.filter((i) => {
    if (i === best || i === 0) return true;
    const { gap, error } = compare(results[best]!, results[i]!);
    return gap <= CLEARLY_BEHIND * error;
  });
};
