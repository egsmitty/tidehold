import { nextFloat } from '../src/engine/index.ts';
import type { Rng } from '../src/engine/index.ts';

/**
 * Separable CMA-ES (Ros and Hansen, 2008), an evolution strategy. Each generation samples points
 * around a mean, moves the mean toward the best of them, and learns how far to step along every
 * axis. "Separable" means it ignores how axes interact, which lets it learn with far fewer samples.
 */

/** Plain data, so that a long run can be saved and resumed. */
export interface EvolutionState {
  generation: number;
  mean: number[];
  /** Overall step size. */
  sigma: number;
  /** Squared step size along each axis, relative to sigma. */
  variance: number[];
  /** Smoothed recent movement of the mean; long paths mean the steps are too short. */
  stepPath: number[];
  variancePath: number[];
  rng: Rng;
}

export interface Sample {
  point: number[];
  /** The normally distributed draw that `point` was made from. */
  draw: number[];
}

export const startEvolution = (size: number, sigma: number, rng: Rng): EvolutionState => ({
  generation: 0,
  mean: Array<number>(size).fill(0),
  sigma,
  variance: Array<number>(size).fill(1),
  stepPath: Array<number>(size).fill(0),
  variancePath: Array<number>(size).fill(0),
  rng,
});

/** A draw from the standard normal distribution (Box-Muller). */
const nextNormal = (rng: Rng): number =>
  Math.sqrt(-2 * Math.log(1 - nextFloat(rng))) * Math.cos(2 * Math.PI * nextFloat(rng));

/** Points to try next. Advances the state's generator. */
export const samplePoints = (state: EvolutionState, count: number): Sample[] =>
  Array.from({ length: count }, () => {
    const draw = state.mean.map(() => nextNormal(state.rng));
    const point = state.mean.map(
      (m, i) => m + state.sigma * Math.sqrt(state.variance[i]!) * draw[i]!,
    );
    return { point, draw };
  });

/** Learns from the samples, given from best to worst. Constants are the published defaults. */
export const evolve = (state: EvolutionState, ranked: Sample[]): EvolutionState => {
  const n = state.mean.length;
  const parents = Math.floor(ranked.length / 2);
  const raw = Array.from(
    { length: parents },
    (_, i) => Math.log((ranked.length + 1) / 2) - Math.log(i + 1),
  );
  const total = raw.reduce((sum, w) => sum + w, 0);
  const shares = raw.map((w) => w / total);
  const effective = 1 / shares.reduce((sum, w) => sum + w * w, 0);

  const pathRate = (4 + effective / n) / (n + 4 + (2 * effective) / n);
  const stepRate = (effective + 2) / (n + effective + 5);
  // Only n numbers are learned instead of n * n, so learning can be faster by this factor.
  const speedUp = (n + 2) / 3;
  const oneRate = Math.min(0.5, (speedUp * 2) / ((n + 1.3) ** 2 + effective));
  const manyRate = Math.min(
    1 - oneRate,
    (speedUp * 2 * (effective - 2 + 1 / effective)) / ((n + 2) ** 2 + effective),
  );
  const damping = 1 + 2 * Math.max(0, Math.sqrt((effective - 1) / (n + 1)) - 1) + stepRate;
  const typicalLength = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));

  const step = state.mean.map((_, i) =>
    shares.reduce((sum, share, k) => sum + share * ranked[k]!.draw[i]!, 0),
  );
  const generation = state.generation + 1;
  const stepPath = state.stepPath.map(
    (p, i) => (1 - stepRate) * p + Math.sqrt(stepRate * (2 - stepRate) * effective) * step[i]!,
  );
  const length = Math.hypot(...stepPath);
  // Pauses the variance path while the step size is still growing fast.
  const settled =
    length / Math.sqrt(1 - (1 - stepRate) ** (2 * generation)) / typicalLength < 1.4 + 2 / (n + 1);
  const variancePath = state.variancePath.map(
    (p, i) =>
      (1 - pathRate) * p +
      (settled ? Math.sqrt(pathRate * (2 - pathRate) * effective) : 0) *
        Math.sqrt(state.variance[i]!) *
        step[i]!,
  );

  return {
    generation,
    mean: state.mean.map((m, i) => m + state.sigma * Math.sqrt(state.variance[i]!) * step[i]!),
    sigma: state.sigma * Math.exp((stepRate / damping) * (length / typicalLength - 1)),
    variance: state.variance.map((v, i) => {
      const spread = shares.reduce(
        (sum, share, k) => sum + share * v * ranked[k]!.draw[i]! ** 2,
        0,
      );
      return (1 - oneRate - manyRate) * v + oneRate * variancePath[i]! ** 2 + manyRate * spread;
    }),
    stepPath,
    variancePath,
    rng: { ...state.rng },
  };
};
