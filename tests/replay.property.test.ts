import fc from 'fast-check';
import { expect, it } from 'vitest';
import { playReplay } from '../src/engine/index.ts';
import { configs, playRandomly } from './randomPlay.ts';

it('replays exactly from the seed and actions, through JSON', () => {
  fc.assert(
    fc.property(
      configs,
      fc.string(),
      fc.option(fc.nat(), { nil: undefined }),
      (config, seed, entropy) => {
        const { state, actions, events } = playRandomly(config, seed, 600, () => {}, entropy);
        const saved = JSON.parse(JSON.stringify({ version: 1, config, seed, entropy, actions }));
        expect(playReplay(saved)).toEqual({ state, events });
      },
    ),
    { numRuns: 15 },
  );
}, 60_000);
