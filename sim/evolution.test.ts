import { describe, expect, it } from 'vitest';
import { evolve, samplePoints, startEvolution } from './evolution.ts';
import type { EvolutionState } from './evolution.ts';

/** A valley whose steepness differs a thousandfold between axes, lowest at (1, 2, 3, ...). */
const cost = (point: number[]): number =>
  point.reduce((sum, x, i) => sum + 1000 ** (i / (point.length - 1)) * (x - (i + 1)) ** 2, 0);

const run = (state: EvolutionState, generations: number): EvolutionState => {
  for (let i = 0; i < generations; i++) {
    const samples = samplePoints(state, 12);
    state = evolve(
      state,
      samples.sort((a, b) => cost(a.point) - cost(b.point)),
    );
  }
  return state;
};

describe('evolution strategy', () => {
  it('finds the lowest point of a badly scaled valley', () => {
    const { mean } = run(startEvolution(8, 0.5, { state: 1 }), 400);
    mean.forEach((x, i) => expect(x).toBeCloseTo(i + 1, 3));
  });

  it('continues identically after being saved and loaded', () => {
    const halfway = run(startEvolution(5, 0.5, { state: 2 }), 20);
    const saved = JSON.parse(JSON.stringify(halfway)) as EvolutionState;
    expect(run(saved, 20)).toEqual(run(halfway, 20));
  });
});
