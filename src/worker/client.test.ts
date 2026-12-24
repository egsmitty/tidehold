import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyAction,
  countCards,
  createGame,
  emptyCounts,
  getLegalActions,
  getPlayerView,
  playersToAct,
} from '../engine/index.ts';
import type { Action, GameState, PlayerId } from '../engine/index.ts';
import { createBotClient } from './client.ts';
import type { BotWorker } from './client.ts';
import type { DecideInput, DecideRequest, WorkerReply } from './protocol.ts';

type Behavior = (request: DecideRequest, send: (reply: WorkerReply) => void) => void;

/** A stand-in for the real worker, with `behavior` in place of a bot. */
const fakeWorkers = (behavior: Behavior, { loads = true } = {}) => {
  const workers: (BotWorker & { terminated: boolean; received: DecideRequest[] })[] = [];
  const spawn = () => {
    const worker = {
      onmessage: null as BotWorker['onmessage'],
      onerror: null as BotWorker['onerror'],
      terminated: false,
      received: [] as DecideRequest[],
      postMessage(request: DecideRequest) {
        worker.received.push(request);
        queueMicrotask(() => behavior(request, (data) => worker.onmessage?.({ data })));
      },
      terminate() {
        worker.terminated = true;
      },
    };
    if (loads) queueMicrotask(() => worker.onmessage?.({ data: { type: 'ready' } }));
    workers.push(worker);
    return worker;
  };
  return { workers, spawn };
};

const config = {
  playerCount: 3,
  boardType: 'randomAll',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
} as const;

const inputFor = (state: GameState, player: PlayerId): DecideInput => ({
  view: getPlayerView(state, player),
  history: [],
  legal: getLegalActions(state, player),
});

/** The first decision of a game: where to put a settlement. */
const opening = (): { state: GameState; player: PlayerId; input: DecideInput } => {
  const { state } = createGame(config, 'client');
  const player = playersToAct(state.phase, state.activePlayer)[0]!;
  return { state, player, input: inputFor(state, player) };
};

/** The same game in the discard phase, with one player holding nine cards. */
const discarding = (): { state: GameState; player: PlayerId } => {
  const { state, player } = opening();
  state.players[player]!.hand = { wood: 5, brick: 0, sheep: 3, wheat: 1, rock: 0 };
  state.supply = { wood: 14, brick: 19, sheep: 16, wheat: 18, rock: 19 };
  state.phase = { kind: 'discarding', owed: state.players.map((_, id) => (id === player ? 4 : 0)) };
  return { state, player };
};

const expectLegal = (state: GameState, action: Action) =>
  expect(applyAction(state, action)).toMatchObject({ ok: true });

const choose =
  (action: Action): Behavior =>
  ({ id }, send) =>
    send({ type: 'decided', id, decision: { action, explanation: [{ label: 'x', value: 1 }] } });

describe('bot client', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("returns the bot's own decision and keeps the worker", async () => {
    const { input } = opening();
    const { workers, spawn } = fakeWorkers(choose(input.legal[7]!));
    const client = createBotClient(spawn);
    const decision = await client.decide('hard', input, 'seed');
    expect(decision).toEqual({
      action: input.legal[7],
      explanation: [{ label: 'x', value: 1 }],
    });
    await client.decide('hard', input, 'seed');
    expect(workers).toHaveLength(1);
    expect(workers[0]!.received[0]).toMatchObject({ level: 'hard', seed: 'seed', input });
  });

  it('replaces the worker and plays a legal move when the bot throws', async () => {
    const { state, input } = opening();
    const { workers, spawn } = fakeWorkers(({ id }, send) =>
      send({ type: 'failed', id, message: 'boom' }),
    );
    const client = createBotClient(spawn);
    const { action, error } = await client.decide('hard', input, 'seed');
    expectLegal(state, action);
    expect(error).toBe('boom');
    expect(workers.map((w) => w.terminated)).toEqual([true, false]);
  });

  it('cuts off a bot that hangs, then works again', async () => {
    const { state, input } = opening();
    let hang = true;
    const { workers, spawn } = fakeWorkers((request, send) => {
      if (!hang) choose(input.legal[0]!)(request, send);
    });
    const client = createBotClient(spawn);
    const settled = vi.fn();
    const pending = client.decide('hard', input, 'seed').then((result) => {
      settled();
      return result;
    });
    await vi.advanceTimersByTimeAsync(1499);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const { action, error } = await pending;
    expectLegal(state, action);
    expect(error).toContain('1500 ms');
    expect(workers[0]!.terminated).toBe(true);

    hang = false;
    expect(await client.decide('hard', input, 'seed')).not.toHaveProperty('error');
  });

  it('gives up on a worker that never loads', async () => {
    const { state, input } = opening();
    const { spawn } = fakeWorkers(() => undefined, { loads: false });
    const pending = createBotClient(spawn).decide('easy', input, 'seed');
    await vi.advanceTimersByTimeAsync(5000);
    const { action, error } = await pending;
    expectLegal(state, action);
    expect(error).toContain('did not start');
  });

  it('survives workers that cannot be created or that crash', async () => {
    const { state, input } = opening();
    const broken = createBotClient(() => {
      throw new Error('no workers here');
    });
    const first = await broken.decide('easy', input, 'seed');
    expectLegal(state, first.action);
    expect(first.error).toContain('no workers here');

    const { workers, spawn } = fakeWorkers(() => workers[0]!.onerror?.({ message: 'crashed' }));
    const second = await createBotClient(spawn).decide('easy', input, 'seed');
    expectLegal(state, second.action);
    expect(second.error).toBe('crashed');
  });

  it('replaces an illegal move', async () => {
    const { state, player, input } = opening();
    const { spawn } = fakeWorkers(choose({ player, type: 'endTurn' }));
    const { action, error } = await createBotClient(spawn).decide('easy', input, 'seed');
    expectLegal(state, action);
    expect(error).toContain('Illegal move');
  });

  it('makes a valid discard when the bot fails to', async () => {
    const { state, player } = discarding();
    const { spawn } = fakeWorkers(({ id }, send) => send({ type: 'failed', id, message: 'boom' }));
    const input = inputFor(state, player);
    const { action } = await createBotClient(spawn).decide('easy', input, 'seed');
    expectLegal(state, action);
    expect(action.type === 'discard' && countCards(action.cards)).toBe(4);
  });

  it('judges unlisted actions such as discards with the engine', async () => {
    const { state, player } = discarding();
    const input = inputFor(state, player);
    const discard = (cards: object): Action => ({
      player,
      type: 'discard',
      cards: { ...emptyCounts(), ...cards },
    });
    const decide = (action: Action) =>
      createBotClient(fakeWorkers(choose(action)).spawn).decide('easy', input, 'seed');
    expect(await decide(discard({ wood: 4 }))).not.toHaveProperty('error');
    expect(await decide(discard({ wood: 3 }))).toHaveProperty('error');
    expect(await decide(discard({ rock: 4 }))).toHaveProperty('error');
  });

  it('answers queued decisions one at a time, each with its full time', async () => {
    const { input } = opening();
    const { workers, spawn } = fakeWorkers(({ id }, send) => {
      setTimeout(() => send({ type: 'decided', id, decision: { action: input.legal[id]! } }), 1000);
    });
    const client = createBotClient(spawn);
    const both = Promise.all([
      client.decide('hard', input, 'a'),
      client.decide('hard', input, 'b'),
    ]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await both).toEqual([{ action: input.legal[1] }, { action: input.legal[2] }]);
    expect(workers).toHaveLength(1);
  });

  it('settles a waiting decision when disposed', async () => {
    const { state, input } = opening();
    const { workers, spawn } = fakeWorkers(() => undefined);
    const client = createBotClient(spawn);
    const pending = client.decide('hard', input, 'seed');
    await vi.advanceTimersByTimeAsync(10);
    client.dispose();
    expectLegal(state, (await pending).action);
    expect(workers.every((w) => w.terminated)).toBe(true);
  });
});
