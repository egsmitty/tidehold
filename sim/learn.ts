import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gameStage, measure } from '../src/bots/evaluate.ts';
import { createHeuristicBot } from '../src/bots/heuristic.ts';
import { FULL_STRENGTH } from '../src/bots/position.ts';
import { FEATURES, WEIGHTS, blendWeights } from '../src/bots/weights.ts';
import {
  type GameEvent,
  type Rng,
  applyInPlace,
  createGame,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  nextFloat,
  nextInt,
  playersToAct,
  seedToState,
  shuffle,
} from '../src/engine/index.ts';
import { defaultWorkers } from './pool.ts';
import { parseCount } from './report.ts';

/**
 * Learns the weights in src/bots/search/outlook.ts.
 *
 * npm run learn -- [--games 3000] [--workers N] [--out FILE]
 *
 * Strong bots play each other, and positions are noted along with who went on to win. A softmax
 * model then learns weights that turn the four players' features into chances of winning. A fifth
 * of the games is held back to test it.
 */
const SEATS = 4;
const SIZE = FEATURES.length;
const STAGES = 3;
/** Some players err on purpose, so that lopsided positions turn up too. */
const NOISE = [0, 0, 1, 3];

/** One position: how far the game was, who won it, and each player's features. */
interface Sample {
  stage: number;
  winner: number;
  features: Float64Array[];
}

const playAndNote = (game: number): Sample[] => {
  const rng: Rng = { state: seedToState(`learn/${game}`) };
  const { state, events } = createGame(
    {
      playerCount: SEATS,
      boardType: 'randomAll',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
    },
    `learn-${game}`,
  );
  const seats = Array.from({ length: SEATS }, (_, seat) => ({
    bot: createHeuristicBot({ ...FULL_STRENGTH, noise: NOISE[nextInt(rng, NOISE.length)]! }),
    rng: { state: seedToState(`learn/${game}/${seat}`) },
    history: getVisibleEvents(events, seat),
  }));

  const noted: Omit<Sample, 'winner'>[] = [];
  let lastTurn = 0;
  while (state.phase.kind !== 'gameOver' && state.turn < 400) {
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    const seat = seats[player]!;
    const { action } = seat.bot.decide({
      view: getPlayerView(state, player),
      history: seat.history,
      legal: getLegalActions(state, player),
      rng: seat.rng,
      budget: { iterations: 0 },
    });
    // Once a turn, somewhere between the roll and the end of the turn.
    const settled = state.phase.kind === 'actions' && state.turn !== lastTurn;
    if (settled && (action.type === 'endTurn' || nextFloat(rng) < 0.15)) {
      lastTurn = state.turn;
      noted.push({
        stage: gameStage(state),
        features: seats.map((_, id) => Float64Array.from(measure(state, id))),
      });
    }
    const news: GameEvent[] = [];
    const error = applyInPlace(state, action, news);
    if (error) throw new Error(error.message);
    seats.forEach(({ history }, id) => history.push(...getVisibleEvents(news, id)));
  }
  if (state.phase.kind !== 'gameOver') return [];
  const { winner } = state.phase;
  return noted.map((sample) => ({ ...sample, winner }));
};

/** How much each of the three columns of weights counts at this stage. */
const blend = (stage: number): number[] =>
  stage < 0.5 ? [1 - 2 * stage, 2 * stage, 0] : [0, 2 - 2 * stage, 2 * stage - 1];

const chances = (scores: number[]): number[] => {
  const top = Math.max(...scores);
  const raw = scores.map((score) => Math.exp(score - top));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((value) => value / sum);
};

type Score = (features: Float64Array, stage: number) => number;

/** Average log loss (lower is better), and how often the favorite won. */
const judge = (samples: Sample[], score: Score) => {
  let loss = 0;
  let right = 0;
  for (const { stage, winner, features } of samples) {
    const p = chances(features.map((f) => score(f, stage)));
    loss -= Math.log(Math.max(p[winner]!, 1e-12)) / samples.length;
    if (p[winner] === Math.max(...p)) right += 1 / samples.length;
  }
  return `log loss ${loss.toFixed(3)}, favorite wins ${(100 * right).toFixed(1)}%`;
};

/** Fits the model by gradient descent (Adam) with a little shrinkage. */
const fit = (samples: Sample[]): Float64Array => {
  const EPOCHS = 8;
  const BATCH = 512;
  const RATE = 0.01;
  const SHRINK = 1e-3;
  const rng: Rng = { state: 1 };

  const weights = new Float64Array(STAGES * SIZE);
  const slope = new Float64Array(weights.length);
  const drift = new Float64Array(weights.length);
  const spread = new Float64Array(weights.length);
  let step = 0;
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    const order = shuffle(rng, samples);
    for (let start = 0; start + BATCH <= order.length; start += BATCH) {
      slope.fill(0);
      for (const { stage, winner, features } of order.slice(start, start + BATCH)) {
        const mix = blend(stage);
        const p = chances(features.map((f) => dot(weights, f, mix)));
        features.forEach((f, player) => {
          const miss = (p[player]! - (player === winner ? 1 : 0)) / BATCH;
          for (let s = 0; s < STAGES; s++)
            if (mix[s] !== 0)
              for (let i = 0; i < SIZE; i++) slope[s * SIZE + i]! += miss * mix[s]! * f[i]!;
        });
      }
      step++;
      for (let i = 0; i < weights.length; i++) {
        const g = slope[i]! + SHRINK * weights[i]!;
        drift[i] = 0.9 * drift[i]! + 0.1 * g;
        spread[i] = 0.999 * spread[i]! + 0.001 * g * g;
        const size = Math.sqrt(spread[i]! / (1 - 0.999 ** step)) + 1e-8;
        weights[i]! -= (RATE * (1 - epoch / EPOCHS) * (drift[i]! / (1 - 0.9 ** step))) / size;
      }
    }
  }
  return weights;
};

const dot = (weights: Float64Array, features: Float64Array, mix: number[]): number => {
  let sum = 0;
  for (let s = 0; s < STAGES; s++)
    if (mix[s] !== 0)
      for (let i = 0; i < SIZE; i++) sum += mix[s]! * weights[s * SIZE + i]! * features[i]!;
  return sum;
};

/** Features differ a lot in size, so each is divided by its typical spread while learning. */
const spreads = (samples: Sample[]): Float64Array => {
  const rows = samples.flatMap(({ features }) => features);
  return Float64Array.from({ length: SIZE }, (_, i) => {
    const mean = rows.reduce((sum, f) => sum + f[i]!, 0) / rows.length;
    return Math.sqrt(rows.reduce((sum, f) => sum + (f[i]! - mean) ** 2, 0) / rows.length) || 1;
  });
};

const collect = async (games: number, workers: number): Promise<Sample[][]> => {
  const byGame: Sample[][] = [];
  await Promise.all(
    Array.from(
      { length: workers },
      (_, first) =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(fileURLToPath(import.meta.url), {
            workerData: { first, games, workers },
          });
          worker.on('message', ({ game, samples }) => (byGame[game] = samples));
          worker.on('error', reject);
          worker.on('exit', () => resolve());
        }),
    ),
  );
  return byGame;
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      games: { type: 'string' },
      workers: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const games = parseCount('games', values.games) ?? 3000;
  const byGame = await collect(games, parseCount('workers', values.workers) ?? defaultWorkers());

  // Whole games are held back: positions of one game are too alike to be on both sides.
  const split = Math.floor(games * 0.8);
  const train = byGame.slice(0, split).flat();
  const test = byGame.slice(split).flat();
  console.log(`${games} games, ${train.length} positions to learn from, ${test.length} held back`);

  for (const scale of [6, 10, 15, 25]) {
    const byHand: Score = (features, stage) =>
      blendWeights(WEIGHTS, stage).reduce((sum, w, i) => sum + w * features[i]!, 0) / scale;
    console.log(`hand-made weights / ${scale}: ${judge(test, byHand)}`);
  }

  const scale = spreads(train);
  const scaled = train.map((sample) => ({
    ...sample,
    features: sample.features.map((f) => f.map((value, i) => value / scale[i]!)),
  }));
  const weights = fit(scaled).map((w, i) => w / scale[i % SIZE]!);
  console.log(`learned weights: ${judge(test, (f, stage) => dot(weights, f, blend(stage)))}`);

  // Ten units are one step on the log-odds scale, as the search expects.
  const table = FEATURES.map((name, i) => {
    const columns = [0, 1, 2].map((s) => Number((10 * weights[s * SIZE + i]!).toFixed(3)));
    return `  ${name}: [${columns.join(', ')}],`;
  }).join('\n');
  if (values.out) writeFileSync(values.out, `${table}\n`);
  else console.log(table);
};

if (isMainThread) {
  await main();
} else {
  const { first, games, workers } = workerData as { first: number; games: number; workers: number };
  for (let game = first; game < games; game += workers)
    parentPort!.postMessage({ game, samples: playAndNote(game) });
}
