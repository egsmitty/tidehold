import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomCustomBoard } from '../sim/customBoards.ts';
import { playGame } from '../sim/game.ts';
import { createBot, type BotLevel } from '../src/bots/index.ts';
import {
  applyAction,
  boardProblem,
  checkAction,
  countCards,
  createBoard,
  createGame,
  emptyCounts,
  getLegalActions,
  getPlayerView,
  HARBOR_EDGES,
  HEXES,
  playersToAct,
  playReplay,
  RESOURCES,
} from '../src/engine/index.ts';
import type {
  Action,
  Board,
  GameConfig,
  GameState,
  Phase,
  PlayerId,
  ResourceCounts,
  Terrain,
} from '../src/engine/index.ts';
import { GameController, HUMAN, type BotClient } from '../src/ui/game/controller.ts';
import { loadSavedGame, readReplay, type GameSetup } from '../src/ui/game/saves.ts';
import { createBotClient, type BotWorker } from '../src/worker/client.ts';
import { fallbackAction } from '../src/worker/legality.ts';
import type { DecideRequest } from '../src/worker/protocol.ts';

const OFF = { friendlyRobber: false, eventDeck: false, marketDay: false };
const ALL = { friendlyRobber: true, eventDeck: true, marketDay: true };
const CONFIG: GameConfig = {
  playerCount: 3,
  boardType: 'classic',
  targetPoints: 10,
  houseRules: OFF,
};

// --- Strange islands ---

const LAND: Terrain[] = ['forest', 'hills', 'pasture', 'fields', 'mountains'];
const classic = () => createBoard(CONFIG, 'any');
const island = (tile: (hex: number) => [Terrain, number | null], harbors = classic().harbors) => ({
  hexes: HEXES.map((_, hex) => {
    const [terrain, number] = tile(hex);
    return { terrain, number };
  }),
  harbors,
});
const allHarbors = (kind: Board['harbors'][number]['kind']): Board['harbors'] =>
  HARBOR_EDGES.map((edge) => ({ edge, kind }));
/** The classic island with one terrain replaced by the others in turn. */
const without = (gone: Terrain, harbors = classic().harbors): Board => {
  const others = LAND.filter((terrain) => terrain !== gone);
  let next = 0;
  const { hexes } = classic();
  return {
    hexes: hexes.map((hex) =>
      hex.terrain === gone ? { ...hex, terrain: others[next++ % others.length]! } : hex,
    ),
    harbors,
  };
};
const FEW_TILES: Partial<Record<number, [Terrain, number]>> = {
  9: ['forest', 6],
  4: ['hills', 8],
  13: ['pasture', 5],
  8: ['fields', 9],
  10: ['mountains', 10],
};
const COLD = [2, 3, 4, 5, 9, 10, 11, 12];

const STRANGE: Record<string, Board> = {
  'no brick and no harbors': without('hills', []),
  'no rock': without('mountains'),
  'no wheat, harbors only for wheat': without('fields', allHarbors('wheat')),
  'fourteen deserts': island((hex) => FEW_TILES[hex] ?? ['desert', null]),
  'no 6 or 8': island((hex) =>
    hex === 9 ? ['desert', null] : [LAND[hex % 5]!, COLD[hex % COLD.length]!],
  ),
  'every number a 5': island((hex) => (hex === 9 ? ['desert', null] : [LAND[hex % 5]!, 5])),
  'only sheep, with sheep harbors': island(
    (hex) => (hex === 9 ? ['desert', null] : ['pasture', classic().hexes[hex]!.number]),
    allHarbors('sheep'),
  ),
};

const customConfig = (customBoard: Board, more: Partial<GameConfig> = {}): GameConfig => ({
  ...CONFIG,
  boardType: 'custom',
  customBoard,
  ...more,
});

describe('strange islands', () => {
  it.each(Object.entries(STRANGE))('%s: bots finish a sound game', (name, customBoard) => {
    expect(boardProblem(customBoard)).toBeNull();
    const { winner, failure } = playGame({
      config: customConfig(customBoard, { houseRules: ALL }),
      seed: name,
      seats: [{ level: 'medium' }, { level: 'easy' }, { level: 'medium' }],
      iterations: 1,
      turnCap: 900,
      check: true,
    });
    expect(failure).toBeNull();
    expect(winner).not.toBeNull();
  });

  // BUG: when every tile gives the same resource on the same number, the three or four players are
  // together owed more than the supply holds. The shortage rule then pays nobody, every time, and
  // nobody ever has the cards to change that. The editor accepts the board without a word.
  it.fails('an island the editor accepts never freezes for good', () => {
    const frozen = island(
      (hex) => (hex === 0 ? ['desert', null] : ['fields', 6]),
      allHarbors('wheat'),
    );
    if (boardProblem(frozen) !== null) return; // Refusing it would be a fix too.
    const { winner } = playGame({
      config: customConfig(frozen),
      seed: 'frozen',
      seats: [{ level: 'medium' }, { level: 'medium' }, { level: 'medium' }],
      iterations: 1,
      turnCap: 600,
      check: false,
    });
    expect(winner).not.toBeNull();
  });
});

// --- The far end of a long game ---

const cards = (part: Partial<ResourceCounts>): ResourceCounts => ({ ...emptyCounts(), ...part });

/** Seat 1 to act in the middle of a game, holding `hand`. Everything still adds up to 19. */
const lateGame = (hand: ResourceCounts, phase: Phase = { kind: 'actions' }): GameState => {
  const { state } = createGame(CONFIG, 'late');
  state.turn = 90;
  state.activePlayer = 1;
  state.dice = [3, 4];
  state.phase = phase;
  state.buildings[20] = { player: 1, kind: 'settlement' };
  state.players[1]!.stock.settlements -= 1;
  state.players[1]!.hand = hand;
  for (const resource of RESOURCES) state.supply[resource] = 19 - hand[resource];
  return state;
};

const decide = (level: BotLevel, state: GameState, player: PlayerId = 1): Action =>
  createBot(level).decide({
    view: getPlayerView(state, player),
    history: [],
    legal: getLegalActions(state, player),
    rng: { state: 1 },
    budget: { iterations: 30 },
  }).action;

describe.each(['easy', 'medium', 'advisor'] as const)('%s at the far end of a game', (level) => {
  it('stops buying when the development deck is empty', () => {
    const state = lateGame(cards({ sheep: 3, wheat: 1, rock: 1 }));
    state.players[0]!.playedDevCards = {
      knight: 14,
      victoryPoint: 0,
      roadBuilder: 2,
      harvest: 2,
      monopoly: 2,
    };
    state.players[0]!.devCards.victoryPoint = 5;
    state.deck = [];
    expect(getLegalActions(state, 1).some((a) => a.type === 'buyDevCard')).toBe(false);
    expect(checkAction(state, { player: 1, type: 'buyDevCard' })?.message).toMatch(/empty/);
    expect(checkAction(state, decide(level, state))).toBeNull();
  });

  it('plays on with no pieces left to build', () => {
    const state = lateGame(cards({ wood: 4, brick: 4, sheep: 3, wheat: 5, rock: 5 }));
    state.players[1]!.stock = { roads: 0, settlements: 0, cities: 0 };
    const action = decide(level, state);
    expect(checkAction(state, action)).toBeNull();
    expect(action.type).not.toMatch(/^build/);
  });

  it('takes nothing the supply does not have', () => {
    const state = lateGame(cards({ wood: 19, brick: 8 }));
    state.players[0]!.hand = cards({ sheep: 19, wheat: 19 });
    state.players[2]!.hand = cards({ rock: 19 });
    for (const resource of ['sheep', 'wheat', 'rock'] as const) state.supply[resource] = 0;
    for (const action of getLegalActions(state, 1))
      if (action.type === 'supplyTrade') expect(action.want).toBe('brick');
    expect(checkAction(state, decide(level, state))).toBeNull();
  });

  it('discards half of a huge hand', () => {
    const hand = cards({ wood: 9, brick: 7, sheep: 8, wheat: 9, rock: 8 });
    const state = lateGame(hand, { kind: 'discarding', owed: [0, 20, 0] });
    const action = decide(level, state);
    expect(checkAction(state, action)).toBeNull();
    expect(action.type === 'discard' && countCards(action.cards)).toBe(20);
  });
});

it('Harvest takes the one card that is left, and nothing when none is', () => {
  const state = lateGame(cards({ wood: 19, brick: 19, sheep: 19, wheat: 19, rock: 18 }));
  state.players[1]!.devCards.harvest = 1;
  const harvests = () => getLegalActions(state, 1).filter((a) => a.type === 'playHarvest');
  expect(harvests()).toEqual([{ player: 1, type: 'playHarvest', resources: ['rock'] }]);
  state.supply.rock = 0;
  state.players[0]!.hand.rock = 1;
  expect(harvests()).toEqual([]);
});

// --- The controller, with real bots behind the real client ---

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};
beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Runs the bots as bot.worker.ts does, but on this thread. `hold` keeps answers back. */
const localWorkers = () => {
  const held: (() => void)[] = [];
  const control = { hold: false, silent: false, broken: false, requests: 0, held };
  const spawn = (): BotWorker => {
    const worker: BotWorker = {
      onmessage: null,
      onerror: null,
      terminate: () => undefined,
      postMessage: ({ id, level, input, seed }: DecideRequest) => {
        control.requests++;
        if (control.silent) return;
        const answer = () => {
          if (control.broken)
            return worker.onmessage?.({ data: { type: 'failed', id, message: 'broken' } });
          const decision = createBot(level).decide({
            ...input,
            rng: { state: seed.length },
            budget: { iterations: 1 },
          });
          worker.onmessage?.({ data: { type: 'decided', id, decision } });
        };
        if (control.hold) held.push(answer);
        else queueMicrotask(answer);
      },
    };
    queueMicrotask(() => worker.onmessage?.({ data: { type: 'ready' } }));
    return worker;
  };
  return { control, client: () => createBotClient(spawn) };
};

const setup: GameSetup = {
  config: { ...CONFIG, playerCount: 4, boardType: 'randomAll', houseRules: ALL },
  seed: 'far-reef-1',
  opponents: ['easy', 'medium', 'medium'],
};

const begin = (client: BotClient, text?: string) => {
  const restored = text === undefined ? undefined : readReplay(text);
  if (restored && !restored.ok) throw new Error(restored.message);
  const { config, seed, opponents } = restored?.game.saved ?? setup;
  const controller = new GameController({ config, seed, opponents }, client, restored?.game);
  controller.setSpeed('instant');
  controller.begin();
  return controller;
};

const waitForMe = (controller: GameController) =>
  vi.waitFor(
    () => {
      const { yourMove, waitingFor, view } = controller.getSnapshot();
      expect((yourMove && waitingFor === null) || view.phase.kind === 'gameOver').toBe(true);
    },
    { interval: 1, timeout: 5000 },
  );

/** The human's seat, played by the same simple stand-in that replaces a broken bot. */
const myMove = (controller: GameController): Action => {
  const { view, legal } = controller.getSnapshot();
  return fallbackAction({ view, legal: [...legal], history: [] })!;
};

interface Stop {
  phase: string;
  save: string;
}
let stopsFound: Stop[] | null = null;
/** One save from every kind of moment there is, whoever is to act. */
const savesInEveryPhase = (): Stop[] => {
  if (stopsFound) return stopsFound;
  const found = new Map<string, string>();
  for (let game = 0; game < 40 && found.size < 24; game++) {
    const seed = `phases-${game}`;
    let { state } = createGame(setup.config, seed, game);
    const actions: Action[] = [];
    const rng = { state: game };
    const bots = [createBot('weightedRandom'), createBot('medium')];
    while (state.phase.kind !== 'gameOver' && actions.length < 1200) {
      const player = playersToAct(state.phase, state.activePlayer)[0]!;
      const phase = `${player === HUMAN ? 'my' : 'their'} ${state.phase.kind}`;
      if (!found.has(phase))
        found.set(
          phase,
          JSON.stringify({ version: 1, ...setup, seed, entropy: game, actions: [...actions] }),
        );
      const { action } = bots[player === HUMAN ? 0 : 1]!.decide({
        view: getPlayerView(state, player),
        history: [],
        legal: getLegalActions(state, player),
        rng,
        budget: { iterations: 1 },
      });
      // Without a history the usual bots make no offers, so one is slipped in here and there.
      const offer = state.phase.kind === 'actions' && !found.has(`offer ${player}`);
      const mine = RESOURCES.find((r) => state.players[player]!.hand[r] > 0);
      const want = RESOURCES.find((r) => r !== mine)!;
      const chosen: Action =
        offer && mine
          ? {
              player,
              type: 'offerTrade',
              terms: { give: cards({ [mine]: 1 }), want: cards({ [want]: 1 }) },
            }
          : action;
      if (offer && mine) found.set(`offer ${player}`, '');
      const result = applyAction(state, chosen);
      if (!result.ok) throw new Error(result.error.message);
      actions.push(chosen);
      ({ state } = result);
    }
  }
  stopsFound = [...found].flatMap(([phase, save]) => (save ? [{ phase, save }] : []));
  return stopsFound;
};

describe('GameController in every phase', () => {
  const stops = savesInEveryPhase();

  it('has a save from every kind of phase', () => {
    const kinds: Phase['kind'][] = [
      'setupSettlement',
      'setupRoad',
      'beforeRoll',
      'discarding',
      'movingRobber',
      'stealing',
      'actions',
      'tradePending',
      'roadBuilding',
      'marketDay',
    ];
    for (const kind of kinds)
      expect(
        stops.some(({ phase }) => phase === `my ${kind}`),
        kind,
      ).toBe(true);
  });

  it.each(stops)('resumes in $phase and plays on', async ({ save }) => {
    const { client } = localWorkers();
    const controller = begin(client(), save);
    const before = JSON.parse(save).actions.length;
    const { state } = playReplay(JSON.parse(save));
    for (let move = 0; move < 4; move++) {
      await waitForMe(controller);
      if (controller.getSnapshot().view.phase.kind === 'gameOver') break;
      expect(controller.act(myMove(controller))).toBeNull();
    }
    const { problems } = controller.getSnapshot();
    expect(problems).toEqual([]);
    const after = JSON.parse(controller.exportReplay());
    expect(after.actions.length).toBeGreaterThan(before);
    // The moves already made are untouched, and the longer game is still a legal one.
    expect(playReplay({ ...after, actions: after.actions.slice(0, before) }).state).toEqual(state);
    expect(readReplay(JSON.stringify(after)).ok).toBe(true);
    controller.dispose();
  });

  it.each(stops)('a damaged save from $phase is refused with a sentence', ({ save }) => {
    const good = JSON.parse(save);
    const last = good.actions.at(-1);
    const damaged = [
      save.slice(0, -1),
      save.slice(0, Math.floor(save.length / 2)),
      JSON.stringify({ ...good, config: { ...good.config, houseRules: null } }),
      JSON.stringify({ ...good, actions: [...good.actions, last ?? null, null] }),
      JSON.stringify({ ...good, actions: [...good.actions, { player: 9, type: 'endTurn' }] }),
      JSON.stringify({ ...good, actions: [...good.actions, { player: 0, type: 'discard' }] }),
    ];
    for (const text of damaged) {
      localStorage.setItem('tidehold.autosave', text);
      const result = loadSavedGame();
      expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/\.$/) });
    }
  });
});

describe('GameController under trouble', () => {
  it('ignores an answer that belongs to an offer already withdrawn', async () => {
    const { control, client } = localWorkers();
    const save = savesInEveryPhase().find(({ phase }) => phase === 'my actions')!.save;
    const controller = begin(client(), save);
    await waitForMe(controller);
    const { hand } = controller.getSnapshot().view.own;
    const give = RESOURCES.find((r) => hand[r] > 0)!;
    const want = RESOURCES.find((r) => r !== give)!;
    control.hold = true;
    const terms = { give: cards({ [give]: 1 }), want: cards({ [want]: 1 }) };
    expect(controller.act({ player: HUMAN, type: 'offerTrade', terms })).toBeNull();
    await vi.waitFor(() => expect(control.held.length).toBe(1));
    expect(controller.act({ player: HUMAN, type: 'cancelTrade' })).toBeNull();
    const moves = JSON.parse(controller.exportReplay()).actions.length;
    control.held.shift()!();
    await waitForMe(controller);
    expect(JSON.parse(controller.exportReplay()).actions).toHaveLength(moves);
    expect(controller.getSnapshot().view.phase.kind).toBe('actions');
    expect(controller.getSnapshot().problems).toEqual([]);
    controller.dispose();
  });

  it('leaving while a bot thinks changes nothing afterwards', async () => {
    const { control, client } = localWorkers();
    const save = savesInEveryPhase().find(({ phase }) => phase === 'their actions')!.save;
    control.hold = true;
    const controller = begin(client(), save);
    await vi.waitFor(() => expect(control.held.length).toBe(1));
    const saved = localStorage.getItem('tidehold.autosave');
    const changes = vi.fn();
    controller.subscribe(changes);
    controller.dispose();
    control.held.shift()!();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(changes).not.toHaveBeenCalled();
    expect(localStorage.getItem('tidehold.autosave')).toBe(saved);
  });

  it('keeps a game going to the end when every bot is broken', async () => {
    const { control, client } = localWorkers();
    control.broken = true;
    const controller = begin(client());
    for (let move = 0; move < 40; move++) {
      await waitForMe(controller);
      controller.act(myMove(controller));
    }
    await waitForMe(controller);
    expect(controller.getSnapshot().view.turn).toBeGreaterThan(20);
    expect(controller.getSnapshot().problems.length).toBeGreaterThan(20);
    expect(readReplay(controller.bugReport()).ok).toBe(true);
    controller.dispose();
  });

  it('waits no longer than the time limit for a silent bot', async () => {
    vi.useFakeTimers();
    const { control, client } = localWorkers();
    control.silent = true;
    const save = savesInEveryPhase().find(({ phase }) => phase === 'their beforeRoll')!.save;
    const controller = begin(client(), save);
    const moves = () => JSON.parse(controller.exportReplay()).actions.length;
    const before = moves();
    await vi.advanceTimersByTimeAsync(1600);
    expect(moves()).toBe(before + 1);
    expect(controller.getSnapshot().problems[0]).toMatch(/1500 ms/);
    controller.dispose();
  });

  it('says so when storage fills up mid-game, and stops saying so once it works again', async () => {
    const { client } = localWorkers();
    const controller = begin(client());
    await waitForMe(controller);
    const working = localStorage.setItem;
    let full = true;
    vi.stubGlobal('localStorage', {
      ...memoryStorage(),
      setItem: (key: string, value: string) => {
        if (full) throw new DOMException('full', 'QuotaExceededError');
        working(key, value);
      },
    });
    controller.act(myMove(controller));
    expect(controller.getSnapshot().saveStatus).toBe('failed');
    await waitForMe(controller);
    full = false;
    controller.act(myMove(controller));
    expect(controller.getSnapshot().saveStatus).toBe('saved');
    controller.dispose();
  });
});

it('a custom island survives the trip through a save', () => {
  const customBoard = randomCustomBoard({ state: 4 });
  const config = customConfig(customBoard);
  const text = JSON.stringify({ version: 1, config, seed: 'x', actions: [], opponents: undefined });
  const result = readReplay(text);
  expect(result.ok && result.game.state.board).toEqual(customBoard);
});
