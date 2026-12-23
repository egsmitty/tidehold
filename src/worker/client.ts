import type { BotDecision, BotLevel } from '../bots/index.ts';
import { fallbackAction, findProblem } from './legality.ts';
import type { DecideInput, DecideRequest, WorkerReply } from './protocol.ts';

export type { DecideInput } from './protocol.ts';

export interface ClientDecision extends BotDecision {
  /** Set when the bot failed and `action` is a stand-in; it belongs in the bug report. */
  error?: string;
}

export interface BotClient {
  /**
   * Resolves with a legal action whatever the bot does. It rejects only when the player has
   * nothing to decide, which is a mistake in the calling code.
   */
  decide(
    level: BotLevel,
    input: DecideInput,
    seed: string,
    timeLimitMs?: number,
  ): Promise<ClientDecision>;
  dispose(): void;
}

/** The part of Worker used here, so that tests can supply a fake. */
export interface BotWorker {
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(request: DecideRequest): void;
  terminate(): void;
}

const DEFAULT_TIME_LIMIT_MS = 1500;
/** Loading the code is not thinking time, but it must not hang the game either. */
const STARTUP_LIMIT_MS = 5000;
/** The bot is told to stop a little early, so that a normal search never gets cut off. */
const THINKING_SHARE = 0.8;

const spawnBotWorker = (): BotWorker =>
  new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' }) as BotWorker;

interface Running {
  worker: BotWorker;
  ready: boolean;
}

export const createBotClient = (spawn: () => BotWorker = spawnBotWorker): BotClient => {
  let running: Running | null = null;
  let disposed = false;
  let nextId = 1;
  let queue: Promise<unknown> = Promise.resolve();
  /** The decision being waited for, if any. */
  let current: {
    id: number;
    onReady(): void;
    onDecision(decision: BotDecision): void;
    onFailure(message: string): void;
  } | null = null;

  const stop = () => {
    if (!running) return;
    running.worker.onmessage = null;
    running.worker.onerror = null;
    running.worker.terminate();
    running = null;
  };

  const start = (): Running => {
    const started: Running = { worker: spawn(), ready: false };
    started.worker.onmessage = ({ data }) => {
      if (data.type === 'ready') {
        started.ready = true;
        current?.onReady();
      } else if (data.id === current?.id) {
        if (data.type === 'decided') current.onDecision(data.decision);
        else current.onFailure(data.message);
      }
    };
    started.worker.onerror = (event) => {
      const message = event.message || 'The bot worker could not be loaded';
      if (current) current.onFailure(message);
      else stop(); // Nobody is waiting; the next decision starts a new one.
    };
    running = started;
    return started;
  };

  /** Replaces a worker that may be stuck, so that the next decision finds a fresh one. */
  const restart = () => {
    stop();
    try {
      start();
    } catch {
      // The next decision tries again and reports the problem if it persists.
    }
  };

  const run = (level: BotLevel, input: DecideInput, seed: string, timeLimitMs: number) =>
    new Promise<ClientDecision>((resolve, reject) => {
      const id = nextId++;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const settle = () => {
        clearTimeout(timer);
        current = null;
      };
      const fail = (message: string) => {
        settle();
        if (!disposed) restart();
        const action = fallbackAction(input);
        if (action) resolve({ action, error: message });
        else reject(new Error(`Player ${input.view.viewer} has nothing to decide (${message})`));
      };
      const startClock = () => {
        clearTimeout(timer);
        timer = setTimeout(() => fail(`No decision within ${timeLimitMs} ms`), timeLimitMs);
      };

      current = {
        id,
        onReady: startClock,
        onDecision: (decision) => {
          let problem: string | null;
          try {
            problem = findProblem(input, decision.action);
          } catch (error) {
            problem = String(error);
          }
          if (problem) return fail(`Illegal move ${JSON.stringify(decision?.action)}: ${problem}`);
          settle();
          resolve(decision);
        },
        onFailure: fail,
      };

      if (disposed) return fail('The bot client was disposed');
      try {
        const { worker, ready } = running ?? start();
        if (ready) startClock();
        else timer = setTimeout(() => fail('The bot worker did not start'), STARTUP_LIMIT_MS);
        worker.postMessage({ id, level, input, seed, thinkingMs: timeLimitMs * THINKING_SHARE });
      } catch (error) {
        fail(String(error));
      }
    });

  restart(); // Load the code now, so that the first decision is quick.

  return {
    decide(level, input, seed, timeLimitMs = DEFAULT_TIME_LIMIT_MS) {
      // One at a time, so that a waiting decision's time limit does not run out in the queue.
      const result = queue.then(() => run(level, input, seed, timeLimitMs));
      queue = result.catch(() => undefined);
      return result;
    },
    dispose() {
      disposed = true;
      current?.onFailure('The bot client was disposed');
      stop();
    },
  };
};
