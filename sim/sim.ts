import process from 'node:process';
import { parseArgs } from 'node:util';
import { BOARD_TYPES, seedToState } from '../src/engine/index.ts';
import type { GameConfig } from '../src/engine/index.ts';
import type { BotLevel } from '../src/bots/index.ts';
import { randomCustomBoard } from './customBoards.ts';
import type { GameResult, GameSpec } from './game.ts';
import { defaultWorkers, playGames } from './pool.ts';
import { fingerprint, parseCount, saveFailures, showProgress, timed } from './report.ts';

/**
 * npm run sim -- --games N [--check] [--workers N] [--seed TEXT]
 * Plays games between the random bots. With --check, every invariant is tested after every action.
 */
const { values } = parseArgs({
  options: {
    games: { type: 'string' },
    check: { type: 'boolean', default: false },
    workers: { type: 'string' },
    seed: { type: 'string', default: 'sim' },
  },
});

const TURN_CAP = 2000;

/** Steps through all 640 combinations of players, board type, house rules and target points. */
const configFor = (game: number, seed: string): GameConfig => {
  const boardType = BOARD_TYPES[(game >> 1) % 4]!;
  return {
    playerCount: game & 1 ? 3 : 4,
    boardType,
    ...(boardType === 'custom' && {
      customBoard: randomCustomBoard({ state: seedToState(`${seed}/custom board`) }),
    }),
    targetPoints: 8 + (game % 5),
    houseRules: {
      friendlyRobber: (game & 8) !== 0,
      eventDeck: (game & 16) !== 0,
      marketDay: (game & 32) !== 0,
      tradeFirst: (game & 64) !== 0,
    },
  };
};

const specFor = (game: number): GameSpec => {
  const seed = `${values.seed}-${game}`;
  const config = configFor(game, seed);
  const levels: BotLevel[] = ['random', 'weightedRandom'];
  return {
    config,
    seed,
    seats: Array.from({ length: config.playerCount }, (_, seat) => ({
      // Changes every 64 games, so that it doesn't move in step with the settings above.
      level: levels[(seat + (game >> 6)) % 2]!,
    })),
    iterations: 1,
    turnCap: TURN_CAP,
    check: values.check,
  };
};

const games = parseCount('games', values.games) ?? 1000;
const workers = parseCount('workers', values.workers) ?? defaultWorkers();
const specs = Array.from({ length: games }, (_, game) => specFor(game));

const { value: results, seconds } = await timed(() =>
  playGames(specs, workers, showProgress('games', games)),
);

const total = (pick: (result: GameResult, game: number) => number) =>
  results.reduce((sum, result, game) => sum + pick(result, game), 0);
const actions = total((result) => result.actions);
const failures = saveFailures(results);
const kinds = (kind: string) => total((result) => (result.failure?.kind === kind ? 1 : 0));

console.log(`${games} games, ${actions} actions, ${workers} workers, ${seconds.toFixed(1)} s`);
console.log(`${(games / seconds).toFixed(1)} games/s, ${(actions / seconds).toFixed(0)} actions/s`);
console.log(`Average length: ${(total((result) => result.turns) / games).toFixed(1)} turns`);
const cappedOn = (type: string) =>
  total(({ capped }, game) => (capped && specs[game]!.config.boardType === type ? 1 : 0));
console.log(
  `Hit the ${TURN_CAP}-turn cap: ${total(({ capped }) => (capped ? 1 : 0))} ` +
    `(${BOARD_TYPES.map((type) => `${type} ${cappedOn(type)}`).join(', ')})`,
);
const cappedSeeds = specs.filter((_, game) => results[game]!.capped).map(({ seed }) => seed);
if (cappedSeeds.length) console.log(`  capped seeds: ${cappedSeeds.slice(0, 10).join(', ')}`);
console.log(`Crashes: ${kinds('crash')}`);
console.log(
  values.check
    ? `Invariant violations: ${kinds('violation')}`
    : 'Invariants were not checked (add --check)',
);
console.log(
  `Illegal moves: ${kinds('illegal')}, stuck games: ${kinds('stuck')}, ` +
    `replay mismatches: ${kinds('replay')}`,
);
console.log(`Results fingerprint: ${fingerprint(results)}`);
process.exitCode = failures ? 1 : 0;
