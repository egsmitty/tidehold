import fc from 'fast-check';
import { expect, it } from 'vitest';
import { longestTrail } from '../src/engine/index.ts';
import { checkInvariants, configs, playRandomly } from './randomPlay.ts';

it('keeps every invariant after every action', () => {
  const seen = new Set<string>();
  fc.assert(
    fc.property(configs, fc.string(), (config, seed) => {
      playRandomly(config, seed, 1200, (state, action) => {
        seen.add(action.type);
        checkInvariants(state);
        state.players.forEach((p, id) => {
          if (['buildRoad', 'buildSettlement'].includes(action.type))
            expect(p.roadLength).toBe(longestTrail(state.roads, state.buildings, id));
        });
      });
    }),
    { numRuns: 25 },
  );
  // The run is only meaningful if it reached nearly every kind of action.
  expect(seen.size).toBeGreaterThanOrEqual(18);
}, 60_000);
