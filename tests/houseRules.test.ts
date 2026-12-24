import { describe, expect, it, vi } from 'vitest';
import { playGame } from '../sim/game.ts';
import { createBot, type BotLevel } from '../src/bots/index.ts';
import {
  applyAction,
  canAfford,
  checkAction,
  countCards,
  createGame,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  HEXES,
  nextInt,
  playersToAct,
  robberSpots,
  seedToState,
  visiblePointsOf,
} from '../src/engine/index.ts';
import type {
  Action,
  GameConfig,
  GameEvent,
  GameState,
  HouseRules,
  PlayerId,
} from '../src/engine/index.ts';
import { randomCustomBoard } from '../sim/customBoards.ts';

// These play whole games. Seconds are enough, but not when the machine is busy.
vi.setConfig({ testTimeout: 60_000 });

const OFF: HouseRules = {
  friendlyRobber: false,
  eventDeck: false,
  marketDay: false,
  tradeFirst: false,
};
const ALL: HouseRules = {
  friendlyRobber: true,
  eventDeck: true,
  marketDay: true,
  tradeFirst: true,
};
const COMBINATIONS: HouseRules[] = [false, true].flatMap((friendlyRobber) =>
  [false, true].flatMap((eventDeck) =>
    [false, true].flatMap((marketDay) =>
      [false, true].map((tradeFirst) => ({ friendlyRobber, eventDeck, marketDay, tradeFirst })),
    ),
  ),
);
const BOARDS = ['classic', 'randomTiles', 'randomAll', 'custom'] as const;
const LEVELS: BotLevel[] = ['easy', 'medium'];

const configFor = (index: number, playerCount: 3 | 4, houseRules: HouseRules): GameConfig => {
  const boardType = BOARDS[index % BOARDS.length]!;
  return {
    playerCount,
    boardType,
    ...(boardType === 'custom' && { customBoard: randomCustomBoard({ state: index }) }),
    targetPoints: 8 + (index % 5),
    houseRules,
  };
};

describe('every mix of house rules', () => {
  // `check` verifies the legality of each move, every card total, and that the replay is exact.
  // Boards, targets, levels and player counts take turns, to keep this quick.
  it.each(
    COMBINATIONS.map((houseRules, i) => ({
      houseRules,
      i,
      rules:
        Object.keys(houseRules)
          .filter((key) => houseRules[key as keyof HouseRules])
          .join(' + ') || 'none',
    })),
  )('gives a sound, finished game with $rules', ({ houseRules, i }) => {
    const playerCount = i % 2 === Math.floor(i / 4) ? 3 : 4;
    const { winner, failure } = playGame({
      config: configFor(i, playerCount, houseRules),
      seed: `mix-${i}`,
      seats: Array.from({ length: playerCount }, (_, seat) => ({
        level: LEVELS[(seat + i) % 2]!,
      })),
      iterations: 1,
      turnCap: 600,
      check: true,
    });
    expect(failure).toBeNull();
    expect(winner).not.toBeNull();
  });
});

interface Moment {
  before: GameState;
  action: Action;
  after: GameState;
  events: GameEvent[];
}

/** Plays with real bots and shows `watch` every move. */
const watchGame = (
  config: GameConfig,
  seed: string,
  level: BotLevel,
  watch: (moment: Moment) => void,
) => {
  let { state, events } = createGame(config, seed);
  const bot = createBot(level);
  const rng = { state: seedToState(seed) };
  const histories = state.players.map((_, id) => getVisibleEvents(events, id));
  while (state.phase.kind !== 'gameOver') {
    if (state.turn > 600) throw new Error('This game does not end');
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    const { action } = bot.decide({
      view: getPlayerView(state, player),
      history: histories[player]!,
      legal: getLegalActions(state, player),
      rng,
      budget: { iterations: 1 },
    });
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(result.error.message);
    ({ events } = result);
    histories.forEach((history, id) => history.push(...getVisibleEvents(events, id)));
    watch({ before: state, action, after: result.state, events });
    state = result.state;
  }
};

const rulesConfig = (houseRules: Partial<HouseRules>, targetPoints = 10): GameConfig => ({
  playerCount: 4,
  boardType: 'randomAll',
  targetPoints,
  houseRules: { ...OFF, ...houseRules },
});

const touches = (state: GameState, hex: number, is: (owner: PlayerId) => boolean) =>
  HEXES[hex]!.vertices.some((v) => {
    const building = state.buildings[v];
    return building ? is(building.player) : false;
  });

/** Adds up what happens over some games under all three rules, checking each rule on the way. */
const playUnderAllRules = (level: BotLevel, games: number) => {
  const seen = { robberMoves: 0, limited: 0, onOwnLand: 0, shuffles: 0, markets: 0, offers: 0 };
  for (let game = 0; game < games; game++) {
    let drawn = new Set<string>();
    let turns: PlayerId[] = [];
    watchGame(rulesConfig(ALL), `rules-${game}`, level, ({ before, action, after, events }) => {
      const { player } = action;

      if (action.type === 'moveRobber') {
        const isPoor = (id: PlayerId) => id !== player && visiblePointsOf(before, id) <= 2;
        const isMine = (id: PlayerId) => id === player;
        const spots = robberSpots(before, player);
        // On a real board there has always been somewhere else to go.
        expect(touches(before, action.hex, isPoor)).toBe(false);
        seen.robberMoves++;
        if (spots.length < 18) seen.limited++;
        const better = spots.some(
          (hex) => touches(before, hex, (id) => id !== player) && !touches(before, hex, isMine),
        );
        if (better && touches(before, action.hex, isMine)) seen.onOwnLand++;
      }

      for (const event of events) {
        if (event.type === 'stole')
          expect(visiblePointsOf(before, event.victim)).toBeGreaterThan(2);
        if (event.type !== 'rolled') continue;
        expect(drawn.has(event.dice.join())).toBe(false);
        drawn.add(event.dice.join());
        expect(after.dice).toEqual(event.dice);
      }
      if (events.some((event) => event.type === 'eventDeckShuffled')) {
        expect(drawn.size).toBe(30);
        drawn = new Set();
        seen.shuffles++;
      }

      if (events.some((event) => event.type === 'marketOpened')) {
        seen.markets++;
        turns = [];
        expect(after.dice).toEqual([6, 6]);
      }
      if (before.phase.kind === 'marketDay') {
        turns.push(player);
        if (action.type === 'offerTrade') {
          seen.offers++;
          const { give, want } = action.terms;
          expect(canAfford(before.players[player]!.hand, give)).toBe(true);
          expect(Math.abs(countCards(give) - countCards(want))).toBeLessThanOrEqual(1);
        } else expect(action.type).toBe('passMarket');
      }
      if (events.some((event) => event.type === 'marketClosed')) {
        const roller = before.activePlayer;
        expect(turns).toEqual([0, 1, 2, 3].map((i) => (roller + i) % 4));
        expect(after.activePlayer).toBe(roller);
        expect(after.phase.kind).toBe('actions');
      }
    });
  }
  return seen;
};

// Each move is checked as it is made: the robber leaves poor players alone, thirty different
// results are drawn before each reshuffle, and on market day everyone gets one go in turn.
it.each(['easy', 'medium'] as const)('%s bots play sensibly under all three rules', (level) => {
  const seen = playUnderAllRules(level, 3);
  expect(seen.limited).toBeGreaterThan(1);
  expect(seen.shuffles).toBeGreaterThan(1);
  expect(seen.markets).toBeGreaterThan(1);
  expect(seen.offers).toBeLessThan(seen.markets * 2);
  // These bots misjudge close calls on purpose, so this is a rate and not a rule.
  expect(seen.onOwnLand / seen.robberMoves).toBeLessThan(0.1);
});

describe('the event deck', () => {
  it('reports a reshuffle after the draw that caused it', () => {
    const { state } = createGame(rulesConfig({ eventDeck: true }), 'order');
    const seven: GameState = {
      ...state,
      phase: { kind: 'beforeRoll' },
      turn: 1,
      eventDeck: state.eventDeck.slice(0, 7),
    };
    const result = applyAction(seven, { player: seven.activePlayer, type: 'roll' });
    const types = result.ok ? result.events.map((event) => event.type) : [];
    expect(types.slice(0, 2)).toEqual(['rolled', 'eventDeckShuffled']);
  });

  it('keeps the order secret, but not the number left', () => {
    const { state } = createGame(rulesConfig({ eventDeck: true }), 'secret');
    const view = getPlayerView(state, 0);
    expect(view).not.toHaveProperty('eventDeck');
    expect(view.eventDeckSize).toBe(36);
  });

  it('is not disturbed by the fresh randomness that comes with each roll', () => {
    const { state } = createGame(rulesConfig({ eventDeck: true }), 'fresh', 1);
    const start: GameState = { ...state, phase: { kind: 'beforeRoll' }, turn: 1 };
    const roll = (entropy: number) =>
      applyAction(start, { player: start.activePlayer, type: 'roll', entropy });
    const [a, b] = [roll(1), roll(4_000_000_000)];
    if (!a.ok || !b.ok) throw new Error('A roll was refused');
    expect(a.state.dice).toEqual(b.state.dice);
    expect(a.state.eventDeck).toEqual(b.state.eventDeck);
  });
});

describe('open requests on market day', () => {
  it('can be answered with a price by someone whose turn it is not', () => {
    const { state } = createGame(rulesConfig({ marketDay: true }), 'ask');
    const none = { wood: 0, brick: 0, sheep: 0, wheat: 0, rock: 0 };
    state.players[1]!.hand = { ...none, wood: 1 };
    state.players[2]!.hand = { ...none, rock: 1 };
    state.supply = { wood: 18, brick: 19, sheep: 19, wheat: 19, rock: 18 };
    state.turn = 1;
    state.activePlayer = 0;
    state.phase = { kind: 'marketDay', queue: [1, 2, 3] };
    const price = { give: { ...none, wood: 1 }, want: { ...none, rock: 1 } };
    const steps: Action[] = [
      { player: 1, type: 'offerTrade', terms: { give: none, want: price.want } },
      { player: 2, type: 'respondTrade', response: { kind: 'counter', terms: price } },
      { player: 1, type: 'completeTrade', partner: 2 },
    ];
    let now = state;
    for (const action of steps) {
      const result = applyAction(now, action);
      if (!result.ok) throw new Error(result.error.message);
      now = result.state;
    }
    expect(now.players[1]!.hand.rock).toBe(1);
    expect(now.phase).toEqual({ kind: 'marketDay', queue: [2, 3] });
    // One offer each: player 1 has had theirs.
    expect(checkAction(now, { player: 1, type: 'offerTrade', terms: price })).not.toBeNull();
  });
});

it('lets the strongest opponent play under all the rules at once', () => {
  const config = { ...rulesConfig(ALL, 8), playerCount: 3 as const };
  const seed = 'hard-rules';
  const { state: start } = createGame(config, seed);
  // Quick bots reach positions with every kind of phase; Hard then has to handle each kind.
  const kinds = new Map<string, number>();
  const rng = { state: 5 };
  const hard = createBot('advisor');
  const quick = createBot('weightedRandom');
  let state = start;
  const seen: GameEvent[] = [];
  while (state.phase.kind !== 'gameOver') {
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    const input = {
      view: getPlayerView(state, player),
      history: getVisibleEvents(seen, player),
      legal: getLegalActions(state, player),
      rng,
      budget: { iterations: 40 },
    };
    const kind = state.phase.kind;
    const times = kinds.get(kind) ?? 0;
    if (times < 3 || nextInt(rng, 80) === 0) {
      kinds.set(kind, times + 1);
      expect(checkAction(state, hard.decide(input).action)).toBeNull();
    }
    const result = applyAction(state, quick.decide(input).action);
    if (!result.ok) throw new Error(result.error.message);
    seen.push(...result.events);
    state = result.state;
  }
  for (const kind of ['beforeRoll', 'actions', 'movingRobber', 'marketDay', 'setupSettlement'])
    expect(kinds.get(kind), kind).toBeGreaterThan(0);
});
