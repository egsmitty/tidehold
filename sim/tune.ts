import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { FEATURES, WEIGHTS } from '../src/bots/index.ts';
import type { BotLevel, Weights } from '../src/bots/index.ts';
import { seedToState } from '../src/engine/index.ts';
import { evolve, samplePoints, startEvolution } from './evolution.ts';
import type { EvolutionState } from './evolution.ts';
import type { GameResult, GameSpec } from './game.ts';
import { defaultWorkers, playGames } from './pool.ts';
import {
  CACHE,
  parseCount,
  percent,
  saveFailures,
  showProgress,
  timed,
  winInterval,
} from './report.ts';

/**
 * npm run tune -- [--generations N] [--population N] [--boards N] [--level medium|hard]
 *                 [--iterations N] [--holdout N] [--workers N] [--reset]
 *
 * Improves the evaluation weights by self-play: one bot with candidate weights against three with
 * the current ones. Progress is saved after every generation; run it again to continue up to
 * --generations in total. It ends with a test on boards that tuning never sees.
 */
const { values } = parseArgs({
  options: {
    generations: { type: 'string' },
    population: { type: 'string' },
    boards: { type: 'string' },
    level: { type: 'string', default: 'medium' },
    iterations: { type: 'string' },
    holdout: { type: 'string' },
    workers: { type: 'string' },
    reset: { type: 'boolean', default: false },
  },
});

const SEATS = 4;
const TURN_CAP = 2000;
/** First step size: most candidates' weights then lie within about 25% of the current ones. */
const FIRST_STEP = 0.25;
/** A point of lead counts for this much of a win; it says more per game than wins alone. */
const POINT_VALUE = 0.05;

const level = values.level as BotLevel;
if (level !== 'medium' && level !== 'hard') throw new Error('--level must be medium or hard');
const generations = parseCount('generations', values.generations) ?? 30;
const population = parseCount('population', values.population) ?? 16;
if (population < 4) throw new Error('--population must be at least 4');
const boards = parseCount('boards', values.boards) ?? 15;
const iterations = parseCount('iterations', values.iterations) ?? 100;
const holdoutBoards = parseCount('holdout', values.holdout) ?? 250;
const workers = parseCount('workers', values.workers) ?? defaultWorkers();

const folder = join(CACHE, 'tune');
const stateFile = join(folder, `${level}-state.json`);
const weightsFile = join(folder, `${level}-weights.json`);

/** A point holds one number per weight; e to that power multiplies it, so signs never flip. */
const weightsAt = (point: number[]): Weights =>
  Object.fromEntries(
    FEATURES.map((name, feature) => [
      name,
      WEIGHTS[name].map((weight, stage) =>
        Number((weight * Math.exp(point[feature * 3 + stage]!)).toFixed(4)),
      ),
    ]),
  ) as unknown as Weights;

const specsFor = (weights: Weights, seeds: string[]): GameSpec[] =>
  seeds.flatMap((seed) =>
    Array.from({ length: SEATS }, (_, own) => ({
      config: {
        playerCount: 4 as const,
        boardType: 'randomAll' as const,
        targetPoints: 10,
        houseRules: {
          friendlyRobber: false,
          eventDeck: false,
          marketDay: false,
          tradeFirst: false,
        },
      },
      seed,
      seats: Array.from({ length: SEATS }, (_, seat) =>
        seat === own ? { level, weights } : { level, weights: WEIGHTS },
      ),
      iterations,
      turnCap: TURN_CAP,
      check: false,
    })),
  );

const isWin = ({ winner }: GameResult, game: number) => winner === game % SEATS;

const scoreOf = (results: GameResult[]): number =>
  results.reduce((sum, result, game) => {
    const own = result.points[game % SEATS]!;
    const others = (result.points.reduce((a, b) => a + b, 0) - own) / (SEATS - 1);
    return sum + (isWin(result, game) ? 1 : 0) + POINT_VALUE * (own - others);
  }, 0) / results.length;

const winRateOf = (results: GameResult[]) => results.filter(isWin).length / results.length;

const play = async (label: string, specs: GameSpec[]): Promise<GameResult[]> => {
  const results = await playGames(specs, workers, showProgress(label, specs.length));
  if (saveFailures(results)) throw new Error('A game failed, so the scores mean nothing. Stopped.');
  return results;
};

/** The saved run, which only makes sense together with the weights it started from. */
interface SavedRun {
  base: Weights;
  evolution: EvolutionState;
}

const load = (): EvolutionState => {
  if (values.reset || !existsSync(stateFile)) {
    return startEvolution(FEATURES.length * 3, FIRST_STEP, { state: seedToState('tune') });
  }
  const saved = JSON.parse(readFileSync(stateFile, 'utf8')) as SavedRun;
  if (JSON.stringify(saved.base) !== JSON.stringify(WEIGHTS)) {
    throw new Error('The weights in src/bots changed since the saved run. Start over with --reset');
  }
  console.log(`Resuming after generation ${saved.evolution.generation}`);
  return saved.evolution;
};

const save = (evolution: EvolutionState) => {
  mkdirSync(folder, { recursive: true });
  const run: SavedRun = { base: WEIGHTS, evolution };
  // Renaming is all or nothing, so stopping the program here can't leave half a file.
  writeFileSync(`${stateFile}.new`, JSON.stringify(run));
  renameSync(`${stateFile}.new`, stateFile);
  writeFileSync(weightsFile, JSON.stringify(weightsAt(evolution.mean), null, 2));
};

let evolution = load();
console.log(
  `Tuning ${FEATURES.length * 3} weights of ${level}: ${population} candidates, ` +
    `${boards * SEATS} games each, ${workers} workers`,
);

while (evolution.generation < generations) {
  const generation = evolution.generation + 1;
  // Fresh boards every generation, so that candidates can't specialize in a few of them, but the
  // same boards for all candidates within one, so that luck affects them alike.
  const seeds = Array.from({ length: boards }, (_, board) => `tune-${generation}-${board}`);
  const samples = samplePoints(evolution, population);
  const { value: results, seconds } = await timed(() =>
    play(
      `generation ${generation}`,
      samples.flatMap(({ point }) => specsFor(weightsAt(point), seeds)),
    ),
  );
  const games = boards * SEATS;
  const scored = samples
    .map((sample, i) => {
      const own = results.slice(i * games, (i + 1) * games);
      return { sample, score: scoreOf(own), winRate: winRateOf(own) };
    })
    .sort((a, b) => b.score - a.score);
  evolution = evolve(
    evolution,
    scored.map(({ sample }) => sample),
  );
  save(evolution);
  console.log(
    `generation ${generation}/${generations}: average win rate ${percent(winRateOf(results))}, ` +
      `best ${percent(scored[0]!.winRate)}, step ${evolution.sigma.toFixed(3)}, ` +
      `${seconds.toFixed(1)} s`,
  );
}

const seeds = Array.from({ length: holdoutBoards }, (_, board) => `holdout-${board}`);
const held = await play('held-out boards', specsFor(weightsAt(evolution.mean), seeds));
const [low, high] = winInterval(held.filter(isWin).length, held.length);
console.log(
  `\nHeld-out boards: tuned weights win ${percent(winRateOf(held))} of ${held.length} games ` +
    `against three with the current ones (95% interval ${percent(low)} to ${percent(high)}; ` +
    'equal strength is 25%)',
);
console.log(`Tuned weights: ${relative('.', weightsFile)}`);
