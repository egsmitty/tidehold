import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyInPlace,
  createGame,
  emptyCounts,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  playReplay,
  playersToAct,
} from '../../engine/index.ts';
import { RESOURCES, type Action, type GameEvent, type GameState } from '../../engine/types.ts';
import { fallbackAction, someStateFor } from '../../worker/legality.ts';
import type { DecideInput } from '../../worker/protocol.ts';
import { HUMAN, type BotClient } from '../game/controller.ts';
import { ANSWER_MS } from './clock.ts';
import { RoomClient } from './client.ts';
import type { OnlineGame } from './game.ts';
import { RoomHost, type RoomOptions, type SavedRoom } from './host.ts';
import { localLink } from './localLink.ts';
import { nameProblem } from './names.ts';
import { PROTOCOL, cleanCode, cleanName, newCode, type ToHost, type ToPlayer } from './protocol.ts';
import { throwsOf } from './rollOff.ts';
import { turnTable } from './seats.ts';

const options: RoomOptions = {
  config: {
    playerCount: 4,
    boardType: 'randomAll',
    targetPoints: 8,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: true, tradeFirst: false },
  },
  botLevel: 'easy',
  speed: 'instant',
  turnLimit: 0,
};
/** Builds whatever it can, so that games come to an end; the safe move otherwise. */
const simpleMove = (input: DecideInput): Action | null => {
  const wanted: Action['type'][] = ['buildCity', 'buildSettlement', 'buyDevCard', 'playKnight'];
  const spread = input.view.turn % 3 === 0 ? (['buildRoad', 'supplyTrade'] as const) : [];
  for (const type of [...wanted, ...spread]) {
    const options = input.legal.filter((action) => action.type === type);
    if (options.length > 0) return options[input.view.turn % options.length]!;
  }
  return fallbackAction(input);
};

/** A game after so many simple moves. */
const gameAfter = (
  moves: number,
  visit: (position: GameState, move: number) => void = () => undefined,
) => {
  const { state, events } = createGame(options.config, 'turned');
  for (let i = 0; i < moves && state.phase.kind !== 'gameOver'; i++) {
    visit(state, i);
    const seat = playersToAct(state.phase, state.activePlayer)[0]!;
    const legal = getLegalActions(state, seat);
    const move = simpleMove({ view: getPlayerView(state, seat), legal, history: [] })!;
    expect(applyInPlace(state, move, events)).toBeNull();
  }
  return { state, events };
};

const quickBots = (): BotClient => ({
  decide: async (_level, input) => ({ action: simpleMove(input)! }),
  dispose: () => undefined,
});

/** A room whose saves are kept, and a way in for players. */
const openRoom = (restored?: ConstructorParameters<typeof RoomHost>[4]) => {
  const saves: (SavedRoom | null)[] = [];
  const host = new RoomHost(
    'ABCDE',
    options,
    quickBots(),
    (saved) => saves.push(structuredClone(saved)),
    restored,
  );
  const lines: (() => void)[] = [];
  const join = (name: string, key = name) => {
    const heard: ToPlayer[] = [];
    const client = new RoomClient(
      async () => {
        const [mine, theirs] = localLink<ToHost, ToPlayer>();
        host.connect(theirs);
        lines.push(mine.close);
        return {
          ...mine,
          listen: (message, close) =>
            mine.listen((m) => {
              heard.push(m);
              message(m);
            }, close),
        };
      },
      { name, key },
    );
    return { client, heard, cut: () => lines.at(-1)!() };
  };
  return { host, join, saves };
};

type Player = ReturnType<ReturnType<typeof openRoom>['join']>;
const gameOf = ({ client }: Player) => client.getSnapshot().game;
const joined = (player: Player) =>
  vi.waitFor(() => expect(player.client.getSnapshot().status).toBe('joined'));

/** Throws when it is this player's turn in the roll-off, and begins once everyone has. */
const rollFor = (player: Player) => {
  const game = gameOf(player)!;
  const { events, thrown, online } = game.getSnapshot();
  const throws = throwsOf(
    events.find((event) => event.type === 'rollOff')!,
    online!.host,
  );
  if (thrown === throws.length) game.begin();
  else if (throws[thrown]!.player === HUMAN) game.throwDice();
};

/** Makes a simple move for everyone who has one, until `until` holds. */
const playOn = async (players: Player[], until: () => boolean) => {
  for (let i = 0; i < 40_000 && !until(); i++) {
    for (const player of players) {
      const game = gameOf(player);
      if (!game) continue;
      game.setSpeed('instant');
      if (game.getSnapshot().introOpen) {
        rollFor(player);
        continue;
      }
      const { view, legal } = game.getSnapshot();
      if (!playersToAct(view.phase, view.activePlayer).includes(HUMAN)) continue;
      const action = simpleMove({ view, legal: [...legal], history: [] });
      if (action) game.act(action);
    }
    // Bots take a moment to throw in the roll-off; after that everything goes at full speed.
    const rolling = players.some((player) => gameOf(player)?.getSnapshot().introOpen);
    await new Promise((resolve) => (rolling ? setTimeout(resolve, 5) : setImmediate(resolve)));
  }
  expect(until()).toBe(true);
};

beforeEach(() => vi.stubGlobal('addEventListener', () => undefined));
afterEach(() => vi.unstubAllGlobals());

describe('turning the table', () => {
  const { state, events } = gameAfter(260);
  const count = state.players.length;

  it('comes back to where it was when it is turned the rest of the way', () => {
    for (let seat = 0; seat < count; seat++) {
      const [there, back] = [turnTable(seat, count), turnTable((count - seat) % count, count)];
      const view = getPlayerView(state, seat);
      expect(there.view(view).viewer).toBe(0);
      expect(back.view(there.view(view))).toEqual(view);
      for (const event of getVisibleEvents(events, seat))
        expect(back.event(there.event(event))).toEqual(event);
      for (const action of getLegalActions(state, seat))
        expect(back.action(there.action(action))).toEqual(action);
    }
  });

  it('keeps the rules: a turned position allows exactly the turned moves', () => {
    const sorted = (actions: Action[]) => actions.map((a) => JSON.stringify(a)).sort();
    let compared = 0;
    gameAfter(400, (position, move) => {
      if (move % 7 !== 0 || position.phase.kind === 'tradePending') return;
      compared++;
      for (let seat = 0; seat < position.players.length; seat++) {
        const turned = turnTable(seat, position.players.length);
        const guess = someStateFor(turned.view(getPlayerView(position, seat)));
        // Who can be robbed depends on hands, and the guess has the right number of cards.
        expect(sorted(getLegalActions(guess, 0))).toEqual(
          sorted(getLegalActions(position, seat).map(turned.action)),
        );
      }
    });
    expect(compared).toBeGreaterThan(20);
  });
});

describe('an online room', () => {
  it('seats friends and bots, plays a whole game and goes back to the room', async () => {
    const { host, join, saves } = openRoom();
    const players = [join('Robin'), join('Sam'), join('sam', 'other')];
    await Promise.all(players.map(joined));
    const names = players[1]!.client.getSnapshot().room!.seats.map(({ name }) => name);
    // Turned so that the reader comes first; the second Sam gets a name of their own.
    expect(names.slice(0, 2)).toEqual(['Sam', 'sam 2']);
    expect(names[3]).toBe('Robin');

    host.start();
    const over = () =>
      players.every((p) => gameOf(p)?.getSnapshot().view.phase.kind === 'gameOver');
    await playOn(players, over);

    // Everyone saw the same winner, each from their own chair.
    const colors = players.map((player) => {
      const { game, room } = player.client.getSnapshot();
      const { phase } = game!.getSnapshot().view;
      expect(game!.getSnapshot().problems).toEqual([]);
      return phase.kind === 'gameOver' ? room!.looks[phase.winner]!.color : null;
    });
    expect(new Set(colors).size).toBe(1);
    expect(saves.at(-1)).toBeNull();

    host.backToRoom();
    await vi.waitFor(() => expect(gameOf(players[2]!)).toBeNull());
    expect(players[2]!.client.getSnapshot().room!.playing).toBe(false);
  }, 30_000);

  it('never sends a player what they may not know', async () => {
    const { host, join, saves } = openRoom();
    const players = [join('Robin'), join('Sam')];
    await Promise.all(players.map(joined));
    host.start();
    // A long game, or one that someone won before that.
    const over = () => gameOf(players[0]!)?.getSnapshot().view.phase.kind === 'gameOver';
    await playOn(players, () => over() || (saves.at(-1)?.replay.actions.length ?? 0) > 250);
    const { heard } = players[1]!;
    const events = heard.flatMap((m): GameEvent[] =>
      m.type === 'moved' || m.type === 'game' ? m.events : [],
    );
    for (const event of events) {
      if (event.type === 'boughtDevCard' && event.player !== 0) expect(event.card).toBeNull();
      if (event.type === 'stole' && event.player !== 0 && event.victim !== 0)
        expect(event.resource).toBeNull();
    }
    for (const message of heard) {
      const text = JSON.stringify(message);
      // Nothing that would give away the deck, the dice to come or how to cheat.
      expect(text).not.toMatch(/"(deck|rng|entropy|seed|key)":|"eventDeck":\[/);
      if (message.type === 'moved') expect(message.view.viewer).toBe(0);
    }
  }, 30_000);

  it('keeps a seat for someone who drops out, and lets a bot play until they are back', async () => {
    const { host, join } = openRoom();
    const [robin, sam] = [join('Robin'), join('Sam')];
    await Promise.all([robin, sam].map(joined));
    host.start();
    await vi.waitFor(() => expect(gameOf(sam)).not.toBeNull());
    sam.client.leave();
    await vi.waitFor(() => {
      const seat = robin.client.getSnapshot().room!.seats[1]!;
      expect(seat).toMatchObject({ kind: 'bot', name: 'Sam (bot)' });
    });
    const turnOf = () => gameOf(robin)?.getSnapshot().view.turn ?? 0;
    await playOn([robin], () => turnOf() > 8);

    const back = join('Sam');
    await vi.waitFor(() => expect(gameOf(back)?.getSnapshot().view.turn).toBeGreaterThan(8));
    expect(gameOf(back)!.getSnapshot().introOpen).toBe(false);
    expect(robin.client.getSnapshot().room!.seats[1]).toMatchObject({ name: 'Sam', here: true });
    const from = turnOf();
    await playOn([robin, back], () => turnOf() > from + 8);
    // A stranger can't walk into a running game.
    const stranger = join('Mallory');
    await vi.waitFor(() => expect(stranger.client.getSnapshot().status).toBe('refused'));
  }, 30_000);

  it('lets everyone roll their own dice in turn, in the same order on every screen', async () => {
    const { host, join } = openRoom();
    const players = [join('Robin'), join('Sam')];
    await Promise.all(players.map(joined));
    host.start();
    await vi.waitFor(() => expect(players.every((player) => gameOf(player))).toBe(true));
    const thrown = () => players.map((player) => gameOf(player)!.getSnapshot().thrown);
    const [robin, sam] = players.map((player) => gameOf(player)!) as [OnlineGame, OnlineGame];
    // Sam comes second, so throwing now does nothing, and nobody can play yet.
    sam.throwDice();
    host.setSpeed('fast');
    await vi.waitFor(() => expect(players[1]!.client.getSnapshot().room!.speed).toBe('fast'));
    host.setSpeed('instant');
    expect(thrown()).toEqual([0, 0]);
    robin.throwDice();
    await vi.waitFor(() => expect(thrown()).toEqual([1, 1]));
    sam.throwDice();
    await vi.waitFor(() => expect(thrown()).toEqual([2, 2]));
    // The two bots follow by themselves.
    await vi.waitFor(() => expect(thrown()[1]).toBeGreaterThanOrEqual(4), 4000);
    // The same dice from every chair.
    const orders = [robin, sam].map((game) => {
      const { events, online } = game.getSnapshot();
      return throwsOf(
        events.find((event) => event.type === 'rollOff')!,
        online!.host,
      ).map(({ dice, round }) => [dice, round]);
    });
    expect(orders[0]).toEqual(orders[1]);
    host.close();
  });

  it('gives everyone the speed the host chose, before and during a game', async () => {
    const { host, join, saves } = openRoom();
    const players = [join('Robin'), join('Sam')];
    await Promise.all(players.map(joined));
    const speeds = () => players.map(({ client }) => client.getSnapshot().room?.speed);
    host.setSpeed('fast');
    await vi.waitFor(() => expect(speeds()).toEqual(['fast', 'fast']));
    host.start();
    await vi.waitFor(() => expect(gameOf(players[1]!)).not.toBeNull());
    host.setSpeed('slow');
    await vi.waitFor(() => expect(speeds()).toEqual(['slow', 'slow']));
    expect(saves.at(-1)!.options.speed).toBe('slow');
    host.close();
  });

  it('refuses moves for someone else, and moves that make no sense', async () => {
    const { host, join, saves } = openRoom();
    await joined(join('Robin'));
    const [mine, theirs] = localLink<ToHost, ToPlayer>();
    host.connect(theirs);
    const heard: ToPlayer[] = [];
    mine.listen(
      (m) => heard.push(m),
      () => undefined,
    );
    mine.send({ type: 'hello', protocol: PROTOCOL, name: 'Mallory', key: 'm' });
    await vi.waitFor(() => expect(heard.length).toBeGreaterThan(0));
    host.start();
    await vi.waitFor(() => expect(heard.some((m) => m.type === 'game')).toBe(true));
    const before = saves.at(-1)!.replay.actions.length;
    const bad = [
      { player: 3, type: 'endTurn' },
      { player: 0, type: 'discard' },
      { player: 0, type: 'buildCity', vertex: 'x' },
      { player: 0, type: 'nonsense' },
      null,
    ];
    for (const action of bad) mine.send({ type: 'act', action: action as never });
    await vi.waitFor(() =>
      expect(heard.filter((m) => m.type === 'turnedDown')).toHaveLength(bad.length),
    );
    // The host itself keeps the limits on offers, whatever a player's own copy lets through.
    const cards = (count: number) => ({ wood: 0, brick: 0, sheep: 0, wheat: count, rock: 0 });
    const terms = { give: cards(0), want: cards(10) };
    mine.send({ type: 'act', action: { player: 0, type: 'offerTrade', terms } });
    await vi.waitFor(() =>
      expect(heard.at(-1)).toMatchObject({
        message: expect.stringContaining('at most 4') as string,
      }),
    );
    expect(saves.at(-1)!.replay.actions.length).toBe(before);
  });

  it('opens again after the host was closed', async () => {
    const first = openRoom();
    const players = [first.join('Robin'), first.join('Sam')];
    await Promise.all(players.map(joined));
    first.host.start();
    await playOn(players, () => (first.saves.at(-1)?.replay.actions.length ?? 0) > 60);
    first.host.close();
    await vi.waitFor(() => expect(players[1]!.client.getSnapshot().status).toBe('closed'));

    const saved = first.saves.at(-1)!;
    const second = openRoom({ saved, ...playReplay(saved.replay) });
    const again = [second.join('Robin'), second.join('Sam')];
    await vi.waitFor(() => expect(again.every((p) => gameOf(p))).toBe(true));
    await playOn(again, () => (second.saves.at(-1)?.replay.actions.length ?? 0) > 120);
  }, 30_000);
});

describe('when someone is slow, leaves or drops out', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => vi.useRealTimers());
  const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  /** Robin hosts and Sam joined. The roll-off is over. */
  const table = async (limit: 0 | 60 = 0) => {
    const room = openRoom();
    const [robin, sam] = [room.join('Robin'), room.join('Sam')];
    await settle();
    room.host.setTurnLimit(limit);
    room.host.start();
    await settle();
    for (let i = 0; i < 60 && gameOf(robin)!.getSnapshot().introOpen; i++) {
      for (const player of [robin, sam])
        if (gameOf(player)!.getSnapshot().introOpen) rollFor(player);
      await settle(1000);
    }
    await settle(1000);
    const moves = () => room.saves.at(-1)?.replay.actions.length ?? Infinity;
    return { ...room, robin, sam, moves };
  };
  /** Moves for these players only, for so much time. */
  const play = async (players: Player[], seconds: number) => {
    for (let i = 0; i < seconds * 2; i++) {
      for (const player of players) {
        const { view, legal } = gameOf(player)!.getSnapshot();
        if (!playersToAct(view.phase, view.activePlayer).includes(HUMAN)) continue;
        const action = simpleMove({ view, legal: [...legal], history: [] });
        if (action) gameOf(player)!.act(action);
        await settle();
      }
      await settle(500);
    }
  };
  const turnOf = (player: Player) => gameOf(player)!.getSnapshot().view.turn;
  /** Plays until this turn, and no further, because a game at this speed is soon over. */
  const playTo = async (players: Player[], turn: number, seconds: number) => {
    for (let i = 0; i < seconds && turnOf(players[0]!) < turn; i++) await play(players, 1);
    expect(turnOf(players[0]!)).toBeGreaterThanOrEqual(turn);
  };

  it('waits for a player who thinks, as long as there is no timer', async () => {
    const { host, robin, sam, moves } = await table(0);
    await play([robin], 10);
    const before = moves();
    await play([robin], 300);
    expect(moves()).toBe(before);
    expect(gameOf(sam)!.getSnapshot().yourMove).toBe(true);
    host.close();
  });

  it('goes on when a timer runs out, without taking the seat away', async () => {
    const { host, robin, sam } = await table(60);
    await play([robin], 10);
    expect(gameOf(robin)!.getSnapshot().clock!.players).toEqual([1]);
    expect(gameOf(sam)!.getSnapshot().clock!.players).toEqual([0]);
    await playTo([robin], 9, 900);
    expect(robin.client.getSnapshot().room!.seats[1]).toMatchObject({ kind: 'person' });
    // And Sam can simply play again.
    await playTo([robin, sam], turnOf(robin) + 5, 40);
    expect(gameOf(sam)!.getSnapshot().problems).toEqual([]);
    host.close();
  });

  it('keeps going when nobody does anything at all', async () => {
    const { host, robin } = await table(60);
    for (let i = 0; i < 100 && turnOf(robin) < 12; i++) await settle(30_000);
    expect(turnOf(robin)).toBeGreaterThanOrEqual(12);
    host.close();
  });

  it('can be given a timer in the middle of a game', async () => {
    const { host, robin, sam, moves } = await table(0);
    await play([robin], 10);
    const before = moves();
    host.setTurnLimit(60);
    await play([robin], 65);
    expect(moves()).toBeGreaterThan(before);
    expect(sam.client.getSnapshot().room!.turnLimit).toBe(60);
    host.setTurnLimit(0);
    await settle();
    expect(gameOf(sam)!.getSnapshot().clock).toBeNull();
    host.close();
  });

  it('lets a bot take over by itself when a lost connection stays lost', async () => {
    const { host, robin, sam, join, moves } = await table(0);
    await play([robin], 5);
    // Sam's copy is gone, not only its line, so it does not call back.
    const before = moves();
    vi.spyOn(sam.client as unknown as { open: () => Promise<void> }, 'open').mockResolvedValue();
    sam.cut();
    await settle();
    const seat = () => robin.client.getSnapshot().room!.seats[1]!;
    expect(seat()).toMatchObject({ kind: 'person', here: false });
    await play([robin], 40);
    expect(moves()).toBe(before);
    await settle(6000);
    expect(seat()).toMatchObject({ kind: 'bot', name: 'Sam (bot)' });
    await playTo([robin], 5, 60);
    const back = join('Sam');
    await settle();
    expect(seat()).toMatchObject({ kind: 'person', name: 'Sam', here: true });
    await playTo([robin, back], turnOf(robin) + 5, 40);
    host.close();
  });

  it('gets a player back in by themselves after a short break, with nothing lost', async () => {
    const { host, robin, sam } = await table(0);
    await play([robin, sam], 10);
    sam.cut();
    await settle();
    expect(sam.client.getSnapshot().status).toBe('lost');
    await settle(4000);
    expect(sam.client.getSnapshot().status).toBe('joined');
    await play([robin, sam], 10);
    await settle(60_000);
    expect(robin.client.getSnapshot().room!.seats[1]).toMatchObject({ kind: 'person', here: true });
    expect(turnOf(sam)).toBe(turnOf(robin));
    host.close();
  });

  it('answers a trade, or gives up cards, for someone who does not', async () => {
    const { host, robin, sam } = await table(60);
    let asked = 0;
    for (let i = 0; i < 400 && asked < 2; i++) {
      await play([robin, sam], 1);
      const { view } = gameOf(robin)!.getSnapshot();
      if (view.phase.kind !== 'actions' || view.activePlayer !== HUMAN) continue;
      const mine = RESOURCES.find((resource) => view.own.hand[resource] > 0);
      if (!mine) continue;
      const other = RESOURCES.find((resource) => resource !== mine)!;
      const terms = {
        give: { ...emptyCounts(), [mine]: 1 },
        want: { ...emptyCounts(), [other]: 1 },
      };
      if (gameOf(robin)!.act({ player: HUMAN, type: 'offerTrade', terms }) !== null) continue;
      asked++;
      await settle(ANSWER_MS + 5000);
      const { phase } = gameOf(robin)!.getSnapshot().view;
      // Everyone has answered now, or the offer is closed.
      if (phase.kind === 'tradePending') expect(phase.responses[1]).not.toBeNull();
    }
    expect(asked).toBeGreaterThan(0);
    host.close();
  });
});

describe('looks and faces', () => {
  it('never gives two players the same color or logo, and bots make way', async () => {
    const { host, join } = openRoom();
    const [robin, sam] = [join('Robin'), join('Sam')];
    await Promise.all([robin, sam].map(joined));
    const looksOf = (player: Player) => player.client.getSnapshot().room!.looks;
    const different = () => {
      for (const part of ['color', 'emblem'] as const)
        expect(new Set(looksOf(robin).map((look) => look[part])).size).toBe(4);
    };
    different();
    // Seat 2 is a bot with color 2, and gives it up.
    sam.client.choose({ color: 2, emblem: 7 });
    await vi.waitFor(() => expect(looksOf(sam)[0]).toEqual({ color: 2, emblem: 7 }));
    different();
    // What Sam has is refused, and so is nonsense.
    robin.client.choose({ color: 2, emblem: 5 });
    robin.client.choose({ color: 5, emblem: 7 });
    robin.client.choose({ color: 99, emblem: -1 });
    robin.client.choose({ color: 6, emblem: 4 });
    await vi.waitFor(() => expect(looksOf(robin)[0]).toEqual({ color: 6, emblem: 4 }));
    different();
    const last = looksOf(robin);
    host.start();
    await vi.waitFor(() => expect(gameOf(robin)).not.toBeNull());
    // Not in the middle of a game.
    robin.client.choose({ color: 5, emblem: 5 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(looksOf(robin)).toEqual(last);
  });

  it('shows a face to everyone from their own chair, but not a flood of them', async () => {
    const { host, join } = openRoom();
    const [robin, sam] = [join('Robin'), join('Sam')];
    await Promise.all([robin, sam].map(joined));
    host.start();
    await vi.waitFor(() => expect(gameOf(robin) && gameOf(sam)).toBeTruthy());
    const seen: [string, number, string][] = [];
    gameOf(robin)!.onEmote((player, emote) => seen.push(['Robin', player, emote]));
    gameOf(sam)!.onEmote((player, emote) => seen.push(['Sam', player, emote]));
    for (const emote of ['laugh', 'cry', 'cry'] as const) gameOf(sam)!.emote(emote);
    gameOf(robin)!.emote('<script>' as never);
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(seen.sort()).toEqual([
      ['Robin', 1, 'laugh'],
      ['Sam', 0, 'laugh'],
    ]);
  });
});

describe('names and codes', () => {
  it('says what is wrong with a name', () => {
    for (const good of ['Robin', 'White_Dababy', 'Zoë 2', 'O’Neil', 'Dickens', 'Hancock', 'Jo'])
      expect(nameProblem(good), good).toBeNull();
    for (const bad of ['', ' ', 'x', '12345', 'You', 'bot', 'sh1thead', 'f.u.c.k', '🎲🎲'])
      expect(nameProblem(bad), bad).not.toBeNull();
  });

  it('tidies up what people type', () => {
    expect(cleanName('  Uncle \n Bob\u202e ')).toBe('Uncle Bob');
    expect(cleanName('x'.repeat(50))).toHaveLength(14);
    expect(cleanName(null)).toBe('');
    expect(cleanName('<b>Zoë</b> 🎲 O’Neil')).toBe('bZoëb O’Neil');
    expect(cleanCode(' ab-cd e9f')).toBe('ABCDE');
    for (let i = 0; i < 50; i++) expect(cleanCode(newCode())).toHaveLength(5);
  });
});
