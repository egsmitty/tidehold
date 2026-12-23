import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { GameResult, GameSpec } from './game.ts';

/** Leaves two cores for the person at the computer. */
export const defaultWorkers = (): number => Math.max(1, availableParallelism() - 2);

/**
 * Plays the games on several threads. Results come back in the order of `specs` whichever game
 * finishes first, so the number of workers never affects them.
 */
export const playGames = (
  specs: GameSpec[],
  workers: number,
  onProgress: (done: number) => void = () => undefined,
): Promise<GameResult[]> =>
  new Promise((resolve) => {
    const results: GameResult[] = Array(specs.length);
    let next = 0;
    let done = 0;
    if (specs.length === 0) return resolve(results);

    const startWorker = () => {
      // run.mjs puts the bundled worker beside the bundled command.
      const worker = new Worker(new URL('./worker.mjs', import.meta.url));
      let index = -1;
      const takeNext = () => {
        if (next >= specs.length) return void worker.terminate();
        index = next++;
        worker.postMessage(specs[index]);
      };
      const store = (result: GameResult) => {
        results[index] = result;
        onProgress(++done);
        if (done === specs.length) resolve(results);
      };
      worker.on('message', (result: GameResult) => {
        store(result);
        takeNext();
      });
      // playGame catches ordinary errors, so this is a thread dying, such as out of memory.
      worker.on('error', (error) => {
        const { config, seed, seats } = specs[index]!;
        store({
          winner: null,
          points: seats.map(() => 0),
          turns: 0,
          actions: 0,
          capped: false,
          failure: {
            kind: 'crash',
            message: `The worker thread died: ${error.stack ?? error}`,
            replay: { version: 1, config, seed, actions: [] },
          },
        });
        if (next < specs.length) startWorker();
      });
      takeNext();
    };
    for (let i = 0; i < Math.min(workers, specs.length); i++) startWorker();
  });
