import { createBot } from '../bots/index.ts';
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
      // Here the clock is the limit; fixed iteration counts are for reproducible benchmarks.
      budget: { iterations: Infinity, deadline: () => performance.now() >= stopAt },
    });
    reply({ type: 'decided', id, decision });
  } catch (error) {
    reply({ type: 'failed', id, message: error instanceof Error ? error.message : String(error) });
  }
};

reply({ type: 'ready' });
