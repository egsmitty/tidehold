import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishedGame } from '../../../tests/browser/finished.ts';
import { savedPositions } from '../../../tests/browser/positions.ts';
import { getPlayerView, playReplay } from '../../engine/index.ts';
import type { Action, GameConfig } from '../../engine/types.ts';
import { fallbackAction } from '../../worker/legality.ts';
import { HUMAN, GameController, type BotClient } from './controller.ts';
import { loadSavedGame, readReplay, type GameSetup } from './saves.ts';

const config: GameConfig = {
  playerCount: 3,
  boardType: 'randomAll',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
};
const setup: GameSetup = { config, seed: 'test-cove-1', opponents: ['easy', 'easy'] };

/** Makes the simplest legal move at once, with no worker. */
const quickClient = (): BotClient => ({
  decide: async (_level, input) => ({ action: fallbackAction(input)! }),
  dispose: () => undefined,
});

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};

/** Lets computer players move until it is the human's turn to act. */
const settle = (controller: GameController) =>
  vi.waitFor(() => {
    const { yourMove, waitingFor } = controller.getSnapshot();
    expect(yourMove && waitingFor === null).toBe(true);
  });

const start = (client = quickClient()) => {
  const controller = new GameController(setup, client);
  controller.setSpeed('instant');
  controller.begin();
  return controller;
};

/** Plays the human's side the same simple way, for a number of moves. */
const playMoves = async (controller: GameController, moves: number) => {
  for (let i = 0; i < moves; i++) {
    await settle(controller);
    const { view, legal } = controller.getSnapshot();
    const action = fallbackAction({ view, legal: [...legal], history: [] } as never)!;
    expect(controller.act(action)).toBeNull();
  }
  await settle(controller);
};

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describe('GameController', () => {
  it('plays computer turns until the human has to act', async () => {
    const controller = start();
    await playMoves(controller, 30);
    expect(controller.getSnapshot().view.turn).toBeGreaterThan(5);
    expect(controller.getSnapshot().problems).toEqual([]);
  });

  it('shows the screen only the human view and visible events', async () => {
    const controller = start();
    await playMoves(controller, 30);
    const replay = JSON.parse(controller.exportReplay());
    const { state } = playReplay(replay);
    const { view, events } = controller.getSnapshot();
    expect(view).toEqual(getPlayerView(state, HUMAN));
    expect(view).not.toHaveProperty('deck');
    expect(view).not.toHaveProperty('rng');
    for (const event of events)
      if (event.type === 'boughtDevCard' && event.player !== HUMAN) expect(event.card).toBeNull();
  });

  it('records fresh randomness for every roll, whoever rolls', async () => {
    const controller = start();
    await playMoves(controller, 20);
    const { actions, entropy } = JSON.parse(controller.exportReplay());
    const rolls = actions.filter((action: Action) => action.type === 'roll');
    expect(rolls.length).toBeGreaterThan(5);
    expect(new Set(rolls.map((roll: { entropy: number }) => roll.entropy)).size).toBe(rolls.length);
    expect(entropy).toEqual(expect.any(Number));
  });

  it('saves after each move and resumes at the same position', async () => {
    const controller = start();
    await playMoves(controller, 12);
    const saved = loadSavedGame();
    if (!saved?.ok) throw new Error('Nothing was saved');
    const resumed = new GameController(setup, quickClient(), saved.game);
    expect(resumed.getSnapshot().view).toEqual(controller.getSnapshot().view);
    expect(resumed.getSnapshot().introOpen).toBe(false);
  });

  it('keeps playing and says so when nothing can be saved', async () => {
    vi.stubGlobal('localStorage', {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('full');
      },
    });
    const controller = start();
    await playMoves(controller, 3);
    expect(controller.getSnapshot().saveStatus).toBe('failed');
  });

  const savedNow = () => {
    const saved = loadSavedGame();
    if (!saved?.ok) throw new Error('Nothing was saved');
    return saved.game;
  };

  it('saves an imported game at once', async () => {
    const other = start();
    await playMoves(other, 6);
    const imported = readReplay(other.exportReplay());
    if (!imported.ok) throw new Error(imported.message);
    await playMoves(start(), 12);
    new GameController(setup, quickClient(), imported.game);
    expect(savedNow().saved.actions).toEqual(imported.game.saved.actions);
  });

  it('stops saving once a game is opened in another tab', async () => {
    const first = start();
    await playMoves(first, 3);
    const second = new GameController(setup, quickClient(), savedNow());
    second.setSpeed('instant');
    second.begin();
    await playMoves(second, 4);
    const { actions } = savedNow().saved;
    await playMoves(first, 1);
    expect(first.getSnapshot().saveStatus).toBe('elsewhere');
    expect(second.getSnapshot().saveStatus).toBe('saved');
    expect(savedNow().saved.actions).toEqual(actions);
  });

  it('keeps a finished game until the next one starts', async () => {
    const finished = JSON.parse(finishedGame());
    const last: Action = finished.actions.pop();
    const almost = readReplay(JSON.stringify(finished));
    if (!almost.ok) throw new Error(almost.message);
    const lastMove: BotClient = {
      decide: async () => ({ action: last }),
      dispose: () => undefined,
    };
    const { config: played, seed, opponents } = almost.game.saved;
    const controller = new GameController(
      { config: played, seed, opponents },
      lastMove,
      almost.game,
    );
    controller.setSpeed('instant');
    if (last.player === HUMAN) controller.act(last);
    else controller.begin();
    await vi.waitFor(() => expect(controller.getSnapshot().view.phase.kind).toBe('gameOver'));
    expect(savedNow().state.phase.kind).toBe('gameOver');

    new GameController(setup, quickClient());
    expect(savedNow().saved.seed).toBe(setup.seed);
  });

  it('gives a rematch the same characters whatever its seed', () => {
    const names = (game: GameController) =>
      game.getSnapshot().opponents.map((opponent) => opponent?.personality);
    const first = new GameController(setup, quickClient());
    for (const seed of ['b', 'c', 'd', 'e'])
      expect(names(new GameController({ ...first.setup, seed }, quickClient()))).toEqual(
        names(first),
      );
  });

  it('turns down every offer from a computer player when there is to be no trading', async () => {
    const saved = readReplay(savedPositions().botOffer);
    if (!saved.ok) throw new Error(saved.message);
    const { config: played, seed, opponents } = saved.game.saved;
    const controller = new GameController(
      { config: played, seed, opponents },
      quickClient(),
      saved.game,
    );
    controller.setSpeed('instant');
    expect(controller.getSnapshot().view.phase.kind).toBe('tradePending');
    controller.setNoTrades(true);
    const mine = JSON.parse(controller.exportReplay()).actions.findLast(
      (action: Action) => action.player === HUMAN,
    );
    expect(mine).toMatchObject({ type: 'respondTrade', response: { kind: 'decline' } });
  });

  it('declines a new offer before the screen can show it', async () => {
    const saved = JSON.parse(savedPositions().botOffer);
    const offer: Action = saved.actions.findLast((action: Action) => action.type === 'offerTrade');
    saved.actions = saved.actions.slice(0, saved.actions.lastIndexOf(offer));
    const before = readReplay(JSON.stringify(saved));
    if (!before.ok) throw new Error(before.message);
    const { config: played, seed, opponents } = before.game.saved;
    let asked = 0;
    const offers: BotClient = {
      ...quickClient(),
      decide: async (_level, input) => ({
        action: asked++ === 0 ? offer : fallbackAction(input)!,
      }),
    };
    const controller = new GameController({ config: played, seed, opponents }, offers, before.game);
    controller.setSpeed('instant');
    controller.setNoTrades(true);
    controller.begin();
    await vi.waitFor(() => {
      const { actions } = JSON.parse(controller.exportReplay());
      const at = actions.length > saved.actions.length ? saved.actions.length : -1;
      expect(actions[at]).toMatchObject({ type: 'offerTrade' });
      expect(actions[at + 1]).toMatchObject({ player: HUMAN, response: { kind: 'decline' } });
    });
  });

  it('holds the computer players still while paused', async () => {
    const controller = start();
    await playMoves(controller, 4);
    controller.setPaused(true);
    while (controller.getSnapshot().yourMove) {
      const { view, legal } = controller.getSnapshot();
      controller.act(fallbackAction({ view, legal: [...legal], history: [] } as never)!);
    }
    const moves = () => JSON.parse(controller.exportReplay()).actions.length;
    const before = moves();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(moves()).toBe(before);
    controller.setPaused(false);
    await settle(controller);
    expect(moves()).toBeGreaterThan(before);
  });

  it('refuses an illegal move with the engine reason and changes nothing', async () => {
    const controller = start();
    await settle(controller);
    const before = controller.getSnapshot().view;
    expect(controller.act({ player: HUMAN, type: 'endTurn' })).toMatch(/\w+/);
    expect(controller.act({ player: 1, type: 'endTurn' })).toMatch(/yourself/);
    expect(controller.getSnapshot().view).toBe(before);
  });

  it('reports a bot failure, plays on, and puts it in the bug report', async () => {
    const working = quickClient();
    let failed = false;
    const controller = start({
      ...working,
      decide: async (...input) => {
        const decision = await working.decide(...input);
        if (failed) return decision;
        failed = true;
        return { ...decision, error: 'No decision within 1500 ms' };
      },
    });
    await playMoves(controller, 5);
    expect(controller.getSnapshot().problems).toEqual(['No decision within 1500 ms']);
    const report = controller.bugReport();
    expect(report).toContain('No decision within 1500 ms');
    expect(readReplay(report).ok).toBe(true);
  });
});

describe('readReplay', () => {
  const replay = async () => {
    const controller = start();
    await playMoves(controller, 8);
    return JSON.parse(controller.exportReplay());
  };
  const messageFor = (data: unknown) => {
    const result = readReplay(typeof data === 'string' ? data : JSON.stringify(data));
    return result.ok ? null : result.message;
  };

  it('accepts its own export', async () => {
    expect(messageFor(await replay())).toBeNull();
  });

  it('explains what is wrong with a bad file', async () => {
    const good = await replay();
    expect(messageFor('{nope')).toMatch(/not valid JSON/);
    expect(messageFor([1, 2])).toMatch(/not a saved game/);
    expect(messageFor({ ...good, version: 2 })).toMatch(/format 2/);
    expect(messageFor({ ...good, config: { ...config, playerCount: 9 } })).toMatch(/options/);
    expect(messageFor({ ...good, config: { ...config, boardType: 'custom' } })).toMatch(/board/);
    expect(messageFor({ ...good, entropy: -1 })).toMatch(/randomness/);
    expect(messageFor({ ...good, opponents: ['easy'] })).toMatch(/opponents/);
    expect(messageFor({ ...good, actions: [null] })).toMatch(/Move 1 of 1/);
    expect(messageFor({ ...good, actions: [...good.actions, { player: 0, type: 'fly' }] })).toMatch(
      new RegExp(`Move ${good.actions.length + 1} `),
    );
  });
});
