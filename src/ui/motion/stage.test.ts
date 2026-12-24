import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame, getPlayerView } from '../../engine/index.ts';
import type { GameEvent, PlayerView } from '../../engine/types.ts';
import type { EventWatcher, GameController } from '../game/controller.ts';
import type { Sound } from '../sound/index.ts';
import { DICE_MS, READ_MS, SHAKE_MS, TUMBLE_MS } from './scene.ts';
import { Stage, tableSoFar } from './stage.ts';

const { state } = createGame(
  {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  'stage',
  7,
);
const empty = getPlayerView(state, 0);
/** The table with these hands. Yours is all brick. */
const table = (mine: number, theirs: number): PlayerView => ({
  ...empty,
  activePlayer: 1,
  players: empty.players.map((player, id) => ({
    ...player,
    handCount: id === 0 ? mine : id === 1 ? theirs : 0,
  })),
  own: { ...empty.own, hand: { ...empty.own.hand, brick: mine } },
});

const setUp = (view: PlayerView, { pace = 1, still = false } = {}) => {
  let play: EventWatcher = () => 0;
  const controller = {
    onEvents: (watcher: EventWatcher) => {
      play = watcher;
      return () => undefined;
    },
    getSnapshot: () => ({ view, events: [{ type: 'eventDeckShuffled' }] }),
  } as unknown as GameController;
  const stage = new Stage(controller, { play: () => undefined } as unknown as Sound);
  stage.pace = pace;
  stage.still = still;
  stage.open();
  return { stage, play: (events: GameEvent[], after: PlayerView) => play(events, after) };
};

const ROBBER_MS = 760;
const robbery: GameEvent[] = [
  { type: 'robberMoved', player: 1, hex: 3 },
  { type: 'stole', player: 1, victim: 0, resource: 'brick' },
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', {
    hidden: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    querySelector: () => null,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Stage', () => {
  it('keeps a stolen card in your hand, and the theft out of the log, until it is taken', () => {
    const after = table(2, 6);
    const { stage, play } = setUp(table(3, 5));
    play(robbery, after);
    const now = () => {
      const { eventsShown, theft } = stage.getSnapshot();
      const shown = tableSoFar(after, stage.getSnapshot());
      const hands = [shown.players[0]!.handCount, shown.players[1]!.handCount];
      return { hands, brick: shown.own.hand.brick, eventsShown, news: theft !== null };
    };
    vi.advanceTimersByTime(ROBBER_MS + SHAKE_MS - 10);
    expect(now()).toEqual({ hands: [3, 5], brick: 3, eventsShown: 2, news: false });
    vi.advanceTimersByTime(20);
    expect(now()).toEqual({ hands: [2, 5], brick: 2, eventsShown: Infinity, news: true });
    stage.land(stage.getSnapshot().flights[0]!.id);
    expect(now().hands).toEqual([2, 6]);
    vi.advanceTimersByTime(2000);
    expect(now().news).toBe(false);
  });

  it('shows the end of everything at once when it is skipped', () => {
    const after = table(2, 6);
    const { stage, play } = setUp(table(3, 5));
    play(robbery, after);
    stage.clear();
    expect(tableSoFar(after, stage.getSnapshot())).toBe(after);
    expect(stage.getSnapshot().eventsShown).toBe(Infinity);
    vi.runAllTimers();
    expect(stage.getSnapshot().theft).toBeNull();
  });

  it('says what was stolen without motion too', () => {
    const { stage, play } = setUp(table(3, 5), { still: true });
    play(robbery, table(2, 6));
    vi.advanceTimersByTime(1);
    expect(stage.getSnapshot()).toMatchObject({ flights: [], eventsShown: Infinity });
    expect(stage.getSnapshot().theft?.resource).toBe('brick');
  });

  it('lets a 7 darken the sea only once the dice lie still', () => {
    for (const dice of [
      [3, 4],
      [3, 3],
    ] as [number, number][]) {
      const { stage, play } = setUp(table(3, 5));
      play([{ type: 'rolled', player: 1, dice }], table(3, 5));
      vi.advanceTimersByTime(TUMBLE_MS - 10);
      expect(stage.getSnapshot()).toMatchObject({ seven: false, eventsShown: 1 });
      vi.advanceTimersByTime(20);
      expect(stage.getSnapshot().seven).toBe(dice[1] === 4);
      vi.advanceTimersByTime(READ_MS);
      expect(stage.getSnapshot()).toMatchObject({ held: null, eventsShown: Infinity });
      expect(stage.getSnapshot().toss).not.toBeNull();
      vi.advanceTimersByTime(DICE_MS);
      expect(stage.getSnapshot()).toMatchObject({ seven: false, toss: null });
    }
  });

  it('keeps a new throw on the table when the one before is still gliding away', () => {
    const { stage, play } = setUp(table(3, 5));
    play([{ type: 'rolled', player: 1, dice: [2, 3] }], table(3, 5));
    vi.advanceTimersByTime(TUMBLE_MS + READ_MS + 10);
    expect(stage.getSnapshot().toss).not.toBeNull();
    play([{ type: 'rolled', player: 2, dice: [4, 4] }], table(3, 5));
    // Every moment until the second throw is over: a table held back always has its dice.
    for (let time = 0; time < TUMBLE_MS + READ_MS - 20; time += 20) {
      vi.advanceTimersByTime(20);
      expect(stage.getSnapshot().toss?.player).toBe(2);
      expect(stage.getSnapshot().held).not.toBeNull();
    }
    vi.runAllTimers();
    expect(stage.getSnapshot()).toMatchObject({ toss: null, held: null, highlight: null });
  });

  it('celebrates a win, at once when there is no time or it is skipped', () => {
    const won: GameEvent[] = [{ type: 'gameWon', winner: 1, points: [] }];
    const act = (stage: Stage) => stage.getSnapshot().victory?.act;
    const full = setUp(table(3, 5));
    full.play(won, table(3, 5));
    expect(act(full.stage)).toBe('coming');
    vi.advanceTimersByTime(410);
    expect(act(full.stage)).toBe('hopping');
    vi.runAllTimers();
    expect(act(full.stage)).toBe('over');

    const skipped = setUp(table(3, 5));
    skipped.play(won, table(3, 5));
    skipped.stage.clear();
    expect(act(skipped.stage)).toBe('over');

    for (const options of [{ pace: 0 }, { still: true }]) {
      const { stage, play } = setUp(table(3, 5), options);
      expect(stage.getSnapshot().victory).toBeNull();
      play(won, table(3, 5));
      expect(act(stage)).toBe('over');
    }
  });
});
