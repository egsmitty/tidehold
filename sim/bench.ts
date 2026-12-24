import process from 'node:process';
import { parseArgs } from 'node:util';
import { type BotLevel, HARD_ITERATIONS } from '../src/bots/index.ts';
import type { GameSpec } from './game.ts';
import { defaultWorkers, playGames } from './pool.ts';
import {
  fingerprint,
  parseCount,
  percent,
  saveFailures,
  showProgress,
  timed,
  winInterval,
} from './report.ts';

/**
 * npm run bench -- --quick | --full [--games N] [--iterations N] [--workers N] [--only NAME]
 * One bot against three of another. Each board is played four times, once from every seat.
 */
const { values } = parseArgs({
  options: {
    quick: { type: 'boolean', default: false },
    full: { type: 'boolean', default: false },
    games: { type: 'string' },
    iterations: { type: 'string' },
    workers: { type: 'string' },
    only: { type: 'string' },
  },
});

interface Matchup {
  name: string;
  single: BotLevel;
  others: BotLevel;
  target: string;
  /** Games in quick mode: fewer where decisions are slow, so that it takes about a minute. */
  quickGames: number;
  /** Not one of the spec's four; runs only when asked for by name. */
  extra?: true;
}

const MATCHUPS: Matchup[] = [
  {
    name: 'medium-random',
    single: 'medium',
    others: 'random',
    target: 'at least 95%',
    quickGames: 200,
  },
  {
    name: 'medium-weighted',
    single: 'medium',
    others: 'weightedRandom',
    target: 'at least 85%',
    quickGames: 200,
  },
  {
    name: 'hard-medium',
    single: 'hard',
    others: 'medium',
    target: 'at least 35%, interval above 25%',
    quickGames: 40,
  },
  {
    name: 'easy-medium',
    single: 'easy',
    others: 'medium',
    target: 'at most 20%',
    quickGames: 200,
  },
  {
    name: 'advisor-heuristic',
    single: 'advisor',
    others: 'heuristic',
    target: 'above 25%: searching helps',
    quickGames: 40,
    extra: true,
  },
  {
    name: 'medium-hard',
    single: 'medium',
    others: 'hard',
    target: 'enough to have a chance',
    quickGames: 40,
    extra: true,
  },
];

const FULL_GAMES = 1000;
const TURN_CAP = 2000;
const SEATS = 4;

if (values.quick && values.full) throw new Error('Choose --quick or --full, not both');
const matchups = MATCHUPS.filter(({ name, extra }) =>
  values.only ? name === values.only : !extra,
);
if (matchups.length === 0) {
  throw new Error(`--only must be one of: ${MATCHUPS.map(({ name }) => name).join(', ')}`);
}
const games = parseCount('games', values.games);
const iterations = parseCount('iterations', values.iterations) ?? HARD_ITERATIONS;
const workers = parseCount('workers', values.workers) ?? defaultWorkers();

const specsFor = ({ single, others }: Matchup, boards: number): GameSpec[] =>
  Array.from({ length: boards * SEATS }, (_, game) => ({
    config: {
      playerCount: 4,
      boardType: 'randomAll',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
    },
    seed: `bench-${Math.floor(game / SEATS)}`,
    seats: Array.from({ length: SEATS }, (_, seat) => ({
      level: seat === game % SEATS ? single : others,
    })),
    iterations,
    turnCap: TURN_CAP,
    check: false,
  }));

console.log(
  `${values.full ? 'Full' : 'Quick'} benchmark: ${iterations} iterations, ${workers} workers\n`,
);
let failures = 0;
let totalSeconds = 0;

for (const matchup of matchups) {
  const wanted = games ?? (values.full ? FULL_GAMES : matchup.quickGames);
  const specs = specsFor(matchup, Math.ceil(wanted / SEATS));
  const { value: results, seconds } = await timed(() =>
    playGames(specs, workers, showProgress(matchup.name, specs.length)),
  );
  failures += saveFailures(results);
  totalSeconds += seconds;

  const wins = results.filter(({ winner }, game) => winner === game % SEATS).length;
  const [low, high] = winInterval(wins, results.length);
  const average = (pick: (points: number[], seat: number) => number) =>
    results.reduce((sum, { points }, game) => sum + pick(points, game % SEATS), 0) / results.length;
  const own = average((points, seat) => points[seat]!);
  const rest = average(
    (points, seat) => (points.reduce((sum, p) => sum + p, 0) - points[seat]!) / (SEATS - 1),
  );
  const actions = results.reduce((sum, result) => sum + result.actions, 0);
  const turns = results.reduce((sum, result) => sum + result.turns, 0) / results.length;
  const capped = results.filter((result) => result.capped).length;

  console.log(`${matchup.single} against three ${matchup.others}: ${results.length} games`);
  console.log(
    `  win rate ${percent(wins / results.length)} ` +
      `(95% interval ${percent(low)} to ${percent(high)}), target ${matchup.target}`,
  );
  console.log(
    `  average points ${own.toFixed(2)} against ${rest.toFixed(2)}, ` +
      `${turns.toFixed(1)} turns, ${capped} capped`,
  );
  console.log(
    `  ${(results.length / seconds).toFixed(1)} games/s, ` +
      `${(actions / seconds).toFixed(0)} actions/s, ${seconds.toFixed(1)} s, ` +
      `fingerprint ${fingerprint(results)}\n`,
  );
}

console.log(`Total ${totalSeconds.toFixed(1)} s${failures ? `, ${failures} FAILED GAMES` : ''}`);
process.exitCode = failures ? 1 : 0;
