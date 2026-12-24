import { describe, expect, it } from 'vitest';
import {
  type GameConfig,
  type GameEvent,
  type GameState,
  type PlayerId,
  RESOURCES,
  type Rng,
  applyAction,
  cloneState,
  countCards,
  countDevCards,
  createGame,
  emptyCounts,
  emptyDevCounts,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  nextInt,
  playersToAct,
  seedToState,
  shuffle,
} from '../../engine/index.ts';
import { createCardCounter } from '../counting.ts';
import { createHeuristicBot, explainAction } from '../heuristic.ts';
import { FULL_STRENGTH, readPosition } from '../position.ts';
import { type BotInput, createBot } from '../index.ts';
import { guessState } from './guess.ts';
import { playOut } from './playout.ts';

const BASE: GameConfig = {
  playerCount: 4,
  boardType: 'randomAll',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
};

/** Plays Hard against three weighted-random bots and shows each of Hard's decisions to `visit`. */
const playHard = (
  config: Partial<GameConfig>,
  seed: string,
  iterations: number,
  maxTurns: number,
  visit: (state: GameState, input: BotInput, phase: string) => void = () => undefined,
) => {
  const game = createGame({ ...BASE, ...config }, seed);
  let { state } = game;
  const seats = state.players.map((_, id) => createBot(id === 0 ? 'advisor' : 'weightedRandom'));
  const rngs = seats.map((_, id) => ({ state: seedToState(`${seed}/${id}`) }));
  const histories: GameEvent[][] = seats.map((_, id) => getVisibleEvents(game.events, id));
  while (state.phase.kind !== 'gameOver' && state.turn < maxTurns) {
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    const input: BotInput = {
      view: getPlayerView(state, player),
      history: histories[player]!,
      legal: getLegalActions(state, player),
      rng: rngs[player]!,
      budget: { iterations },
    };
    if (player === 0) visit(state, input, state.phase.kind);
    const result = applyAction(state, seats[player]!.decide(input).action);
    if (!result.ok) throw new Error(`Seat ${player}: ${result.error.message}`);
    state = result.state;
    histories.forEach((history, id) => history.push(...getVisibleEvents(result.events, id)));
  }
  return state;
};

/** Deals every card that `viewer` can't see again. */
const redeal = (state: GameState, viewer: PlayerId, rng: Rng): GameState => {
  const next = cloneState(state);
  const others = next.players.filter((_, id) => id !== viewer);
  const cards = shuffle(
    rng,
    others.flatMap((p) => RESOURCES.flatMap((r) => Array<typeof r>(p.hand[r]).fill(r))),
  );
  const secret = shuffle(rng, [
    ...next.deck,
    ...others.flatMap((p) =>
      (['knight', 'victoryPoint', 'roadBuilder', 'harvest', 'monopoly'] as const).flatMap((c) =>
        Array<typeof c>(p.devCards[c]).fill(c),
      ),
    ),
  ]);
  for (const p of others) {
    const [size, devSize] = [countCards(p.hand), countDevCards(p.devCards)];
    p.hand = emptyCounts();
    p.devCards = emptyDevCounts();
    for (const r of cards.splice(0, size)) p.hand[r] += 1;
    for (const c of secret.splice(0, devSize)) p.devCards[c] += 1;
  }
  next.deck = secret;
  next.rng = nextInt(rng, 2 ** 32);
  return next;
};

describe('the Hard bot', () => {
  it('decides the same when everything it cannot see is dealt again', () => {
    const rng: Rng = { state: 7 };
    let compared = 0;
    playHard({}, 'secrets', 24, 30, (state, input) => {
      const decide = (from: GameState) =>
        createBot('advisor').decide({
          ...input,
          view: getPlayerView(from, 0),
          legal: getLegalActions(from, 0),
          rng: { state: input.rng.state },
        });
      expect(decide(redeal(state, 0, rng))).toEqual(decide(state));
      compared++;
    });
    expect(compared).toBeGreaterThan(30);
  }, 60_000);

  it.each(['a', 'b', 'c'])(
    'only plays legal moves with every house rule on (game %s)',
    (seed) => {
      const phases = new Set<string>();
      const houseRules = {
        friendlyRobber: true,
        eventDeck: true,
        marketDay: true,
        tradeFirst: true,
      };
      const playerCount = seed === 'b' ? 3 : 4;
      const visit = (_: GameState, __: BotInput, phase: string) => phases.add(phase);
      playHard({ houseRules, playerCount }, seed, 24, 120, visit);
      for (const phase of ['setupSettlement', 'setupRoad', 'beforeRoll', 'actions'])
        expect(phases).toContain(phase);
    },
    60_000,
  );

  it('explains the move it makes, even when that is not its first instinct', () => {
    let overruled = 0;
    playHard({}, 'explains', 60, 60, (_, input) => {
      const rng = { state: input.rng.state };
      const { action, explanation } = createBot('advisor').decide({ ...input, rng });
      const instinct = createHeuristicBot(FULL_STRENGTH).decide({ ...input, rng: { state: 1 } });
      // Trades put their own reasons first, and the search never touches them.
      if (explanation![0]!.label.startsWith('trade:')) return;
      const position = readPosition(input, FULL_STRENGTH, createCardCounter());
      expect(explanation).toEqual(explainAction(position, action));
      if (instinct.action.type === 'offerTrade') return;
      if (JSON.stringify(action) !== JSON.stringify(instinct.action)) overruled++;
    });
    expect(overruled).toBeGreaterThan(0);
  }, 60_000);

  it('stops when the deadline passes', () => {
    let checked = 0;
    playHard({}, 'clock', 12, 6, (_, input) => {
      let asked = 0;
      const deadline = () => ++asked > 3;
      const rng = { state: input.rng.state };
      createBot('advisor').decide({ ...input, rng, budget: { iterations: Infinity, deadline } });
      expect(asked).toBeLessThanOrEqual(4);
      checked++;
    });
    expect(checked).toBeGreaterThan(5);
  }, 60_000);
});

it('never lets Hard, lapses and all, use what it cannot see', () => {
  const rng: Rng = { state: 11 };
  playHard({}, 'lapses', 12, 20, (state, input) => {
    const decide = (from: GameState) =>
      createBot('hard').decide({
        ...input,
        view: getPlayerView(from, 0),
        legal: getLegalActions(from, 0),
        rng: { state: input.rng.state },
      });
    expect(decide(redeal(state, 0, rng))).toEqual(decide(state));
  });
}, 60_000);

describe('guesses and playouts', () => {
  it('fit everything the bot can see, and play on without an illegal move', () => {
    const rng: Rng = { state: 3 };
    playHard({}, 'guess', 6, 60, (_, input) => {
      const position = readPosition(input, FULL_STRENGTH, createCardCounter());
      const guess = guessState(position, rng);
      const view = getPlayerView(guess, 0);
      expect({ ...view, eventDeckSize: 0 }).toEqual({ ...input.view, eventDeckSize: 0 });
      for (const r of RESOURCES)
        expect(guess.players.reduce((sum, p) => sum + p.hand[r], guess.supply[r])).toBe(19);
      playOut(guess, guess.turn + 12);
    });
  }, 60_000);

  it('know which results are still in the event deck', () => {
    const rng: Rng = { state: 5 };
    const sorted = (cards: number[]) => [...cards].sort((x, y) => x - y);
    const houseRules = {
      friendlyRobber: false,
      eventDeck: true,
      marketDay: false,
      tradeFirst: false,
    };
    const sizes = new Set<number>();
    playHard({ houseRules }, 'deck', 2, 90, (state, input) => {
      sizes.add(state.eventDeck.length);
      const position = readPosition(input, FULL_STRENGTH, createCardCounter());
      expect(sorted(guessState(position, rng).eventDeck)).toEqual(sorted(state.eventDeck));
    });
    // Far enough for at least one reshuffle.
    expect(sizes.size).toBeGreaterThan(15);
  }, 60_000);
});
