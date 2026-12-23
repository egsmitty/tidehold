import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlayerView, playReplay } from '../../engine/index.ts';
import type { Action, GameConfig } from '../../engine/types.ts';
import { fallbackAction } from '../../worker/legality.ts';
import { HUMAN, GameController, type BotClient } from './controller.ts';
import { loadSavedGame, readReplay, type GameSetup } from './saves.ts';

const config: GameConfig = {
  playerCount: 3,
  boardType: 'randomAll',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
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
    expect(controller.getSnapshot().saveFailed).toBe(true);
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
