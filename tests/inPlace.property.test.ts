import assert from 'node:assert';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { applyInPlace, cloneState, createGame } from '../src/engine/index.ts';
import { configs, playRandomly } from './randomPlay.ts';

it('changes state in place exactly as the pure version does', () => {
  fc.assert(
    fc.property(configs, fc.string(), (config, seed) => {
      const inPlace = createGame(config, seed).state;
      playRandomly(config, seed, 500, (state, action) => {
        const frozen = cloneState(inPlace);
        expect(applyInPlace(inPlace, { ...action, type: 'nonsense' } as never)).not.toBeNull();
        assert.deepStrictEqual(inPlace, frozen);
        expect(applyInPlace(inPlace, action)).toBeNull();
        assert.deepStrictEqual(inPlace, state);
      });
    }),
    { numRuns: 8 },
  );
}, 60_000);
