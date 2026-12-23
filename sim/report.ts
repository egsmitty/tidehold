import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';
import type { GameResult } from './game.ts';

export const CACHE = resolve('.cache');

/** Reads a whole-number flag; undefined stays undefined. */
export const parseCount = (name: string, text: string | undefined): number | undefined => {
  if (text === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(text)) throw new Error(`--${name} needs a positive whole number`);
  return Number(text);
};

/** 95% Wilson score interval for `wins` out of `games`; reliable near 0% and 100% too. */
export const winInterval = (wins: number, games: number): [number, number] => {
  if (games === 0) return [0, 1];
  const z = 1.96;
  const rate = wins / games;
  const middle = rate + (z * z) / (2 * games);
  const spread = z * Math.sqrt((rate * (1 - rate)) / games + (z * z) / (4 * games * games));
  const scale = 1 + (z * z) / games;
  return [Math.max(0, (middle - spread) / scale), Math.min(1, (middle + spread) / scale)];
};

export const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;

/** A fingerprint of the outcomes: equal codes mean identical results. */
export const fingerprint = (results: GameResult[]): string => {
  const outcomes = results.map(({ winner, points, turns, actions }) => [
    winner,
    points,
    turns,
    actions,
  ]);
  return createHash('sha256').update(JSON.stringify(outcomes)).digest('hex').slice(0, 12);
};

/** Writes one replay file per failed game and prints where it is. Returns the failure count. */
export const saveFailures = (
  results: GameResult[],
  folder: string = join(CACHE, 'failures'),
): number => {
  let count = 0;
  for (const { failure } of results) {
    if (!failure) continue;
    count++;
    mkdirSync(folder, { recursive: true });
    const { replay, kind, message } = failure;
    const file = join(folder, `${kind}-${replay.seed}.json`);
    writeFileSync(file, JSON.stringify({ ...replay, failure: { kind, message } }, null, 1));
    // The files hold every detail; a broken rule can fail thousands of games at once.
    if (count <= 10) {
      console.log(`${kind} after ${replay.actions.length} actions: ${relative('.', file)}`);
      console.log(`  ${message.split('\n').slice(0, 4).join('\n  ')}`);
    }
  }
  if (count > 10) console.log(`... and ${count - 10} more in ${relative('.', folder)}`);
  return count;
};

/** A progress line that rewrites itself in a terminal and stays quiet in a log file. */
export const showProgress = (label: string, total: number) => (done: number) => {
  if (!process.stdout.isTTY) return;
  process.stdout.write(done === total ? '\r\x1b[K' : `\r${label}: ${done}/${total}`);
};

/** Runs `work` and returns its result with the seconds it took. */
export const timed = async <T>(work: () => Promise<T>): Promise<{ value: T; seconds: number }> => {
  const start = performance.now();
  const value = await work();
  return { value, seconds: (performance.now() - start) / 1000 };
};
