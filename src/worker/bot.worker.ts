import { createBot, HARD_ITERATIONS } from '../bots/index.ts';
import { seedToState } from '../engine/index.ts';
import type { DecideRequest, WorkerReply } from './protocol.ts';

const reply = (message: WorkerReply) => self.postMessage(message);

self.onmessage = ({ data }: MessageEvent<DecideRequest>) => {
  const { id, level, input, seed, thinkingMs } = data;
  try {
    const stopAt = performance.now() + thinkingMs;
    const decision = createBot(level).decide({
      ...input,
      rng: { state: seedToState(seed) },
      // On a slow computer the clock runs out first. Benchmarks use the same count and no clock.
      budget: { iterations: HARD_ITERATIONS, deadline: () => performance.now() >= stopAt },
    });
    reply({ type: 'decided', id, decision });
  } catch (error) {
    reply({ type: 'failed', id, message: error instanceof Error ? error.message : String(error) });
  }
};

reply({ type: 'ready' });
