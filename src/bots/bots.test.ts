import { describe, expect, it } from 'vitest';
import {
  applyAction,
  countCards,
  countDevCards,
  createGame,
  emptyCounts,
  emptyDevCounts,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  HEXES,
  nextFloat,
  playersToAct,
  RESOURCES,
  seedToState,
  shuffle,
} from '../engine/index.ts';
import type {
  Board,
  DevCard,
  GameConfig,
  GameEvent,
  GameState,
  PlayerId,
  Resource,
  Rng,
} from '../engine/index.ts';
import { createBot } from './index.ts';
import type { BotDecision, BotLevel, Personality } from './index.ts';

/** Whole games take a while on a busy machine. */
const SLOW = 30_000;
const LEVELS: BotLevel[] = ['random', 'weightedRandom', 'easy', 'medium'];
const BASE: GameConfig = {
  playerCount: 4,
  boardType: 'randomAll',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
};
const HOUSE_RULES = { friendlyRobber: true, eventDeck: true, marketDay: true, tradeFirst: true };

/** Two resources only, a cluster of deserts, and a single harbor. */
const oddBoard = (): Board => ({
  hexes: HEXES.map((_, id) =>
    id % 3 === 0
      ? { terrain: 'desert', number: null }
      : { terrain: id % 3 === 1 ? 'forest' : 'mountains', number: id % 2 ? 6 : 8 },
  ),
  harbors: [],
});

/** Deals everything `viewer` cannot see again, keeping all public counts. */
const reshuffle = (state: GameState, viewer: PlayerId, rng: Rng): GameState => {
  const next = structuredClone(state);
  const others = next.players.filter((_, id) => id !== viewer);

  const resources = shuffle(
    rng,
    others.flatMap((p) => RESOURCES.flatMap((r) => Array<Resource>(p.hand[r]).fill(r))),
  );
  const devCards = shuffle(rng, [
    ...next.deck,
    ...others.flatMap((p) =>
      (Object.keys(p.devCards) as DevCard[]).flatMap((card) =>
        Array<DevCard>(p.devCards[card]).fill(card),
      ),
    ),
  ]);
  for (const player of others) {
    const size = countCards(player.hand);
    const devSize = countDevCards(player.devCards);
    player.hand = emptyCounts();
    for (const r of resources.splice(0, size)) player.hand[r]++;
    player.devCards = emptyDevCounts();
    player.boughtThisTurn = emptyDevCounts();
    for (const card of devCards.splice(0, devSize)) player.devCards[card]++;
  }
  next.deck = devCards;
  next.rng = Math.floor(nextFloat(rng) * 2 ** 32);
  shuffle(rng, next.eventDeck);
  return next;
};

interface GameOptions {
  config?: Partial<GameConfig>;
  seed: string;
  levels: BotLevel[];
  personality?: Personality;
  maxTurns?: number;
  onDecision?: (
    state: GameState,
    player: PlayerId,
    decision: BotDecision,
    askAgain: (other: GameState) => BotDecision,
  ) => void;
}

/** Plays a whole game, failing on any illegal action or a turn that never ends. */
const play = ({ config, seed, levels, personality, maxTurns = 400, onDecision }: GameOptions) => {
  const game = createGame({ ...BASE, ...config, playerCount: levels.length as 3 | 4 }, seed);
  let { state } = game;
  const bots = levels.map((level) => createBot(level));
  const rngs = levels.map((_, id) => ({ state: seedToState(`${seed}/${id}`) }));
  const histories: GameEvent[][] = levels.map((_, id) => getVisibleEvents(game.events, id));
  const phases = new Set<string>();
  let turn = 0;
  let actionsThisTurn = 0;

  while (state.phase.kind !== 'gameOver' && state.turn <= maxTurns) {
    phases.add(state.phase.kind);
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    const ask = (from: GameState, bot = bots[player]!, rng = rngs[player]!) =>
      bot.decide({
        view: getPlayerView(from, player),
        history: histories[player]!,
        legal: getLegalActions(from, player),
        rng,
        budget: { iterations: 1 },
        personality,
      });
    const rngBefore = rngs[player]!.state;
    const decision = ask(state);
    onDecision?.(state, player, decision, (other) =>
      ask(other, createBot(levels[player]!), { state: rngBefore }),
    );

    const result = applyAction(state, decision.action);
    if (!result.ok) {
      throw new Error(
        `${levels[player]} in ${state.phase.kind}: ${JSON.stringify(decision.action)}: ${result.error.message}`,
      );
    }
    state = result.state;
    histories.forEach((history, id) => history.push(...getVisibleEvents(result.events, id)));
    actionsThisTurn = state.turn === turn ? actionsThisTurn + 1 : 0;
    turn = state.turn;
    expect(actionsThisTurn).toBeLessThan(300);
  }
  return { state, phases };
};

describe('every bot', () => {
  it.each(LEVELS)(
    '%s finishes legal games, with and without house rules',
    (level) => {
      const seats = [level, level, level, level];
      const seen = new Set<string>();
      for (const houseRules of [BASE.houseRules, HOUSE_RULES]) {
        for (const seed of ['a', 'b']) {
          const { phases } = play({ seed, levels: seats, config: { houseRules } });
          phases.forEach((phase) => seen.add(phase));
        }
      }
      for (const phase of ['discarding', 'movingRobber', 'stealing', 'marketDay', 'roadBuilding'])
        expect(seen).toContain(phase);
    },
    SLOW,
  );

  it.each(LEVELS)('%s copes with an island missing most resources', (level) => {
    const config = { boardType: 'custom', customBoard: oddBoard() } as const;
    play({
      seed: 'odd',
      levels: [level, level, level],
      config,
      maxTurns: 60,
      onDecision: (_state, _player, { explanation }) =>
        explanation?.forEach(({ value }) => expect(Number.isFinite(value)).toBe(true)),
    });
  });
});

describe('hidden information', () => {
  it.each<BotLevel>(['easy', 'medium'])(
    'never sways %s',
    (level) => {
      const rng = { state: 7 };
      let compared = 0;
      let changed = 0;
      play({
        seed: 'secrets',
        levels: [level, level, level, level],
        config: { houseRules: HOUSE_RULES },
        onDecision: (state, player, decision, askAgain) => {
          const other = reshuffle(state, player, rng);
          expect(getLegalActions(other, player)).toEqual(getLegalActions(state, player));
          if (JSON.stringify(other.players) !== JSON.stringify(state.players)) changed++;
          expect(askAgain(other)).toEqual(decision);
          compared++;
        },
      });
      expect(compared).toBeGreaterThan(200);
      expect(changed).toBeGreaterThan(100);
    },
    SLOW,
  );
});
