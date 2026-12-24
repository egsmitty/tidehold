import type { BotInput, Personality } from '../../bots/index.ts';
import {
  applyAction,
  createGame,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  playersToAct,
  seedToState,
} from '../../engine/index.ts';
import type {
  Action,
  GameConfig,
  GameEvent,
  GameState,
  PlayerId,
  Replay,
} from '../../engine/types.ts';
import { LOOKS, type Look } from '../../shared/seating.ts';
import { PLAYER_NAMES } from '../../shared/strings.ts';
import { EMOTE_GAP_MS, isEmote, type EmoteId } from '../emotes/emotes.ts';
import { fallbackAction } from '../../worker/legality.ts';
import { PAUSE, PAUSE_SCALE, type BotClient } from '../game/controller.ts';
import { PERSONALITY_ORDER, type OpponentLevel } from '../game/saves.ts';
import { freshEntropy, randomSeed } from '../game/seeds.ts';
import type { Speed } from '../game/settings.ts';
import { TurnClock, isTurnLimit, type TurnLimit, type Wait } from './clock.ts';
import { nameProblem } from './names.ts';
import { offerProblem } from './offers.ts';
import {
  PROTOCOL,
  cleanName,
  type Link,
  type Refusal,
  type RoomInfo,
  type Seat,
  type ToHost,
  type ToPlayer,
} from './protocol.ts';
import { openingMs, throwsOf, type Throw } from './rollOff.ts';
import { turnTable } from './seats.ts';

export type HostLink = Link<ToPlayer, ToHost>;

/** Someone who has joined. They keep their seat when their connection drops. */
interface Member {
  /** A secret of their copy of the game, by which a returning player is recognized. */
  key: string;
  name: string;
  look: Look;
  link: HostLink | null;
  /** When they last sent an emote. */
  emoted: number;
  /** A bot plays for them until they are back. */
  replaced: boolean;
  /** Runs while they are away, until a bot takes over. */
  patience?: ReturnType<typeof setTimeout> | undefined;
}

export interface RoomOptions {
  config: GameConfig;
  botLevel: OpponentLevel;
  speed: Speed;
  turnLimit: TurnLimit;
}

/** Enough to open the room again after the host's copy was closed. */
export interface SavedRoom {
  version: 1;
  code: string;
  options: RoomOptions;
  members: { key: string; name: string; look: Look }[];
  replay: Replay;
}

/** How long a roll takes to watch, before the next bot moves. */
const ROLL_MS: Record<Speed, number> = { slow: 5200, medium: 3600, fast: 2500, instant: 0 };
const MOST_PLAYERS = 4;

const isLook = (look: unknown): look is Look => {
  const { color, emblem } = (look ?? {}) as Partial<Look>;
  return [color, emblem].every((n) => Number.isInteger(n) && n! >= 0 && n! < LOOKS);
};
/** In the roll-off: a moment before a bot throws, and how long to wait for people. */
const BOT_THROWS_MS = 700;
const AWAY_MS = 4000;
const IDLE_MS = 25_000;
/** How long everyone waits for a lost connection in a game before a bot plays on. */
export const PATIENCE_MS = 45_000;
/** In a room that was just opened again, friends need longer to find their way back. */
export const REOPEN_PATIENCE_MS = 180_000;
/** What to do for someone whose time is up, without spending anything of theirs. */
const QUIET_PHASES: GameState['phase']['kind'][] = [
  'beforeRoll',
  'actions',
  'tradePending',
  'marketDay',
];
/** Bots that stand in for someone who left play at this level. */
const STAND_IN: OpponentLevel = 'medium';

interface Game {
  id: number;
  state: GameState;
  events: GameEvent[];
  actions: Action[];
  replay: Omit<Replay, 'actions'>;
  /** The roll-off, until everyone has seen who goes first. */
  opening: { throws: Throw[]; thrown: number; ready: Set<Member> } | null;
}

/**
 * The referee of an online room. It runs on the host's computer and is the only one that knows the
 * whole game: every player, the host included, is sent only what their seat may see. Whatever a
 * player sends goes through the same rules as any other move.
 */
export class RoomHost {
  readonly code: string;
  private options: RoomOptions;
  /** In seat order; the host is first. Bots take the seats after them. */
  private readonly members: Member[] = [];
  private game: Game | null = null;
  private games = 0;
  private running = false;
  private closed = false;
  private endPause: (() => void) | null = null;
  private openingTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly clock = new TurnClock(() => {
    this.tellClock();
    void this.runBots();
  });
  private readonly bots: BotClient;
  private readonly onSave: (saved: SavedRoom | null) => void;

  constructor(
    code: string,
    options: RoomOptions,
    bots: BotClient,
    onSave: (saved: SavedRoom | null) => void = () => undefined,
    restored?: { saved: SavedRoom; state: GameState; events: GameEvent[] },
  ) {
    this.code = code;
    this.options = options;
    this.bots = bots;
    this.onSave = onSave;
    if (!restored) return;
    const { saved, state, events } = restored;
    // Rooms saved by an older copy have no speed and no limit.
    this.options = {
      ...options,
      speed: options.speed ?? 'medium',
      turnLimit: options.turnLimit ?? 0,
    };
    const { actions, ...replay } = saved.replay;
    this.members = saved.members.map((m) => ({ ...m, link: null, emoted: 0, replaced: false }));
    this.game = { id: ++this.games, state, events, actions: [...actions], replay, opening: null };
    this.members.forEach((member) => this.beginPatience(member, REOPEN_PATIENCE_MS));
  }

  /** Can change during a game too, for when someone turns out to be slow. */
  setTurnLimit(turnLimit: TurnLimit): void {
    if (!isTurnLimit(turnLimit) || turnLimit === this.options.turnLimit) return;
    this.options = { ...this.options, turnLimit };
    if (this.game) this.save();
    this.tellRoom();
    this.tick();
  }

  /** A bot plays for someone who stays away, so that the others don't have to wait. */
  private beginPatience(member: Member, wait: number): void {
    clearTimeout(member.patience);
    member.patience = setTimeout(() => this.replace(this.members.indexOf(member)), wait);
  }

  /** Unlike the other options, the speed can change during a game. */
  setSpeed(speed: Speed): void {
    if (speed === this.options.speed) return;
    this.options = { ...this.options, speed };
    if (this.game) this.save();
    this.tellRoom();
  }

  /** Takes in a new connection. Who it is follows from its first message. */
  connect(link: HostLink): void {
    let member: Member | null = null;
    link.listen(
      (message) => {
        if (this.closed) return;
        if (message.type === 'hello') member ??= this.welcome(link, message);
        else if (member?.link !== link) return;
        else if (message.type === 'throw') this.throwFor(member);
        else if (message.type === 'ready') this.ready(member);
        else if (message.type === 'act') this.actFor(member, message.action);
        else if (message.type === 'look') this.dress(member, message.look);
        else if (message.type === 'emote') this.emote(member, message.emote);
        else if (message.type === 'leave') this.remove(member);
      },
      () => {
        if (this.closed || member?.link !== link) return;
        member.link = null;
        // In the lobby there is nothing to come back to.
        if (this.game) {
          this.beginPatience(member, PATIENCE_MS);
          this.tellRoom();
          this.awaitThrow();
          this.tick();
        } else this.remove(member);
      },
    );
  }

  private welcome(link: HostLink, hello: Extract<ToHost, { type: 'hello' }>): Member | null {
    const refuse = (reason: Refusal) => {
      link.send({ type: 'refused', reason });
      return null;
    };
    if (hello.protocol !== PROTOCOL) return refuse('version');
    if (typeof hello.key !== 'string' || hello.key === '') return refuse('version');
    let member = this.members.find(({ key }) => key === hello.key);
    if (member) {
      const old = member.link;
      member.link = link;
      member.replaced = false;
      clearTimeout(member.patience);
      if (old !== link) old?.close();
    } else {
      if (this.game) return refuse('playing');
      if (this.members.length >= MOST_PLAYERS) return refuse('full');
      member = {
        key: hello.key,
        name: this.freeName(nameProblem(String(hello.name)) ? 'Guest' : cleanName(hello.name)),
        look: this.freeLook(
          this.members.map(({ look }) => look),
          isLook(hello.look) ? hello.look : undefined,
        ),
        link,
        emoted: 0,
        replaced: false,
      };
      this.members.push(member);
      const { config } = this.options;
      if (this.members.length > config.playerCount)
        this.options = { ...this.options, config: { ...config, playerCount: MOST_PLAYERS } };
    }
    this.tellRoom();
    if (this.game) this.sendGame(member);
    this.awaitThrow();
    this.tick();
    void this.runBots();
    return member;
  }

  /** Two players with one name would be hard to tell apart. */
  private freeName(name: string): string {
    const taken = new Set(this.members.map((m) => m.name.toLowerCase()));
    let free = name;
    for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${name} ${i}`;
    return free;
  }

  /** What nobody in `taken` has, as close to the wish as possible. */
  private freeLook(taken: readonly Look[], wish?: Look): Look {
    const free = (part: keyof Look) => {
      const used = new Set(taken.map((look) => look[part]));
      if (wish && !used.has(wish[part])) return wish[part];
      return Array.from({ length: LOOKS }, (_, i) => i).find((i) => !used.has(i))!;
    };
    return { color: free('color'), emblem: free('emblem') };
  }

  /** Bots never stand in the way: they take what the people leave. */
  private looks(): Look[] {
    const looks = this.members.map(({ look }) => look);
    while (looks.length < this.playerCount) looks.push(this.freeLook(looks));
    return looks;
  }

  private dress(member: Member, look: Look): void {
    if (this.game || !isLook(look)) return;
    const taken = this.members.some(
      (other) =>
        other !== member && (other.look.color === look.color || other.look.emblem === look.emblem),
    );
    if (!taken) member.look = { color: look.color, emblem: look.emblem };
    // Also when it was taken, so that their screen shows by whom.
    this.tellRoom();
  }

  private emote(member: Member, emote: EmoteId): void {
    const now = performance.now();
    if (!this.game || !isEmote(emote) || now - member.emoted < EMOTE_GAP_MS) return;
    member.emoted = now;
    const from = this.members.indexOf(member);
    this.members.forEach(({ link }, seat) =>
      link?.send({ type: 'emote', player: turnTable(seat, this.playerCount).id(from), emote }),
    );
  }

  private remove(member: Member): void {
    if (this.game) {
      // Their seat stays theirs, but the game should not have to wait for them.
      member.replaced = true;
      member.link = null;
      clearTimeout(member.patience);
      this.awaitThrow();
      this.tick();
      void this.runBots();
    } else this.members.splice(this.members.indexOf(member), 1);
    this.tellRoom();
  }

  /** Before a game: sends someone out of the room. `seat` counts from the host. */
  kick(seat: PlayerId): void {
    const member = this.members[seat];
    if (!member || seat === 0 || this.game) return;
    member.link?.send({ type: 'refused', reason: 'removed' });
    member.link = null;
    this.remove(member);
  }

  /** Lets a bot play for someone who is away, until they are back. */
  replace(seat: PlayerId): void {
    const member = this.members[seat];
    const over = this.game?.state.phase.kind === 'gameOver';
    if (member && member.link === null && this.game && !over) this.remove(member);
  }

  change(options: Partial<RoomOptions>): void {
    if (this.game) return;
    this.options = { ...this.options, ...options };
    const { config } = this.options;
    if (config.playerCount < this.members.length)
      this.options.config = { ...config, playerCount: MOST_PLAYERS };
    this.tellRoom();
  }

  start(): void {
    if (this.game) return;
    const { config } = this.options;
    const [seed, entropy] = [randomSeed(), freshEntropy()];
    const { state, events } = createGame(config, seed, entropy);
    const replay = { version: 1 as const, config, seed, entropy };
    const rollOff = events.find((event) => event.type === 'rollOff')!;
    const opening = { throws: throwsOf(rollOff, 0), thrown: 0, ready: new Set<Member>() };
    this.game = { id: ++this.games, state, events: [...events], actions: [], replay, opening };
    this.save();
    this.tellRoom();
    this.members.forEach((member) => this.sendGame(member));
    this.awaitThrow();
  }

  /** Everyone rolls in turn. Waits for whoever is next, but not forever. */
  private awaitThrow(): void {
    clearTimeout(this.openingTimer);
    const opening = this.game?.opening;
    if (!opening || this.closed) return;
    const { speed } = this.options;
    const next = opening.throws[opening.thrown];
    const landing = opening.thrown > 0 ? ROLL_MS[speed] : 0;
    if (!next) {
      // Whoever has not clicked by now has watched it to the end.
      const everyone = this.members.filter(({ link }) => link !== null);
      if (everyone.every((member) => opening.ready.has(member))) return this.endOpening();
      this.openingTimer = setTimeout(() => this.endOpening(), landing + openingMs(speed));
      return;
    }
    const seat = this.seats()[next.player]!;
    const wait = seat.kind === 'bot' ? BOT_THROWS_MS : seat.here ? IDLE_MS : AWAY_MS;
    this.openingTimer = setTimeout(() => this.throwNext(), landing + wait);
  }

  private throwNext(): void {
    const opening = this.game?.opening;
    if (!opening) return;
    opening.thrown++;
    for (const { link } of this.members) link?.send({ type: 'thrown', count: opening.thrown });
    this.awaitThrow();
  }

  private throwFor(member: Member): void {
    const opening = this.game?.opening;
    if (opening?.throws[opening.thrown]?.player === this.members.indexOf(member)) this.throwNext();
  }

  private ready(member: Member): void {
    const opening = this.game?.opening;
    if (!opening || opening.thrown < opening.throws.length) return;
    opening.ready.add(member);
    this.awaitThrow();
  }

  private endOpening(): void {
    if (this.game) this.game.opening = null;
    this.tick();
    void this.runBots();
  }

  /** After a game: everyone goes back to the room, where another can be started. */
  backToRoom(): void {
    if (!this.game) return;
    this.game = null;
    clearTimeout(this.openingTimer);
    this.clock.reset();
    for (const { patience } of this.members) clearTimeout(patience);
    this.onSave(null);
    for (const member of [...this.members])
      if (!member.link) this.members.splice(this.members.indexOf(member), 1);
    this.endPause?.();
    this.tellRoom();
  }

  /** Ends the room for everyone. A running game stays saved unless `forget` is set. */
  close(forget = false): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.openingTimer);
    this.clock.reset();
    for (const { patience } of this.members) clearTimeout(patience);
    if (forget) this.onSave(null);
    for (const { link } of this.members) link?.send({ type: 'closed' });
    this.endPause?.();
    this.bots.dispose();
  }

  private get playerCount(): number {
    return this.options.config.playerCount;
  }

  private personalityOf(seat: PlayerId): Personality {
    const shift = seedToState(this.game?.replay.seed ?? this.code);
    return PERSONALITY_ORDER[(shift + seat) % PERSONALITY_ORDER.length]!;
  }

  private seats(): Seat[] {
    const names = PLAYER_NAMES.filter(
      (name, i) => i > 0 && !this.members.some((m) => m.name.toLowerCase() === name.toLowerCase()),
    );
    return Array.from({ length: this.playerCount }, (_, seat): Seat => {
      const member = this.members[seat];
      if (member && !member.replaced)
        return { kind: 'person', name: member.name, here: member.link !== null };
      return {
        kind: 'bot',
        name: member ? `${member.name} (bot)` : (names[seat - this.members.length] ?? 'Bot'),
        level: member ? STAND_IN : this.options.botLevel,
        personality: this.personalityOf(seat),
      };
    });
  }

  /** Looks again at whom the game waits for, and tells everyone how long that may take. */
  private tick(extra = 0): void {
    this.clock.wait(this.waitNow(), extra);
    this.tellClock();
  }

  private waitNow(): Wait | null {
    if (!this.game || this.game.opening || this.closed) return null;
    const { phase, activePlayer, turn, setupPlaced } = this.game.state;
    const waiting = playersToAct(phase, activePlayer);
    if (waiting.length === 0) return null;
    // Whatever the table is asked runs on a clock of its own, so nobody loses time to the others.
    const asked =
      phase.kind === 'discarding'
        ? 'discard'
        : phase.kind === 'marketDay'
          ? `market/${phase.queue[0]}`
          : phase.kind === 'tradePending' && (phase.marketQueue || !waiting.includes(phase.offerer))
            ? `trade/${phase.offerer}/${waiting.includes(phase.offerer)}`
            : null;
    const seats = this.seats();
    return {
      limit: this.options.turnLimit,
      turn: `${turn}/${activePlayer}/${setupPlaced}`,
      active: activePlayer,
      question: asked,
      people: waiting.filter((id) => {
        const seat = seats[id]!;
        return seat.kind === 'person' && seat.here;
      }),
    };
  }

  private tellClock(): void {
    const running = this.game ? this.clock.running() : null;
    this.members.forEach(({ link }, seat) => {
      const turned = turnTable(seat, this.playerCount);
      link?.send({
        type: 'clock',
        clock: running && { ...running, players: running.players.map(turned.id) },
      });
    });
  }

  private tellRoom(): void {
    const seats = this.seats();
    const looks = this.looks();
    this.members.forEach((member, seat) => {
      const turned = turnTable(seat, this.playerCount);
      const room: RoomInfo = {
        code: this.code,
        ...this.options,
        playing: this.game !== null,
        seats: turned.list(seats),
        looks: turned.list(looks),
        host: turned.id(0),
      };
      member.link?.send({ type: 'room', room });
    });
  }

  private positionFor(seat: PlayerId) {
    const { state } = this.game!;
    const turned = turnTable(seat, this.playerCount);
    return {
      view: turned.view(getPlayerView(state, seat)),
      legal: getLegalActions(state, seat).map(turned.action),
    };
  }

  private eventsFor(seat: PlayerId, events: GameEvent[]): GameEvent[] {
    return getVisibleEvents(events, seat).map(turnTable(seat, this.playerCount).event);
  }

  private sendGame(member: Member): void {
    const seat = this.members.indexOf(member);
    const { id, events, opening } = this.game!;
    member.link?.send({
      type: 'game',
      game: id,
      fresh: opening !== null,
      thrown: opening?.thrown ?? 0,
      events: this.eventsFor(seat, events),
      ...this.positionFor(seat),
    });
  }

  private actFor(member: Member, sent: Action): void {
    if (!this.game) return;
    const seat = this.members.indexOf(member);
    this.clock.awake(seat);
    if (this.clock.isLate(seat)) {
      member.link?.send({ type: 'turnedDown', message: 'Your time is up, so the game goes on.' });
      return;
    }
    let problem: string | null;
    try {
      // Turned back to the host's seating. What a player sends could be anything at all.
      const count = this.playerCount;
      const action = turnTable((count - seat) % count, count).action(sent);
      problem =
        action.player === seat
          ? (offerProblem(this.game.events, this.game.state.phase, action) ?? this.apply(action))
          : 'You can only move for yourself.';
    } catch {
      problem = 'That move could not be read.';
    }
    if (problem !== null) member.link?.send({ type: 'turnedDown', message: problem });
    else void this.runBots();
  }

  private apply(chosen: Action): string | null {
    const game = this.game!;
    const { opening } = game;
    if (opening && opening.thrown < opening.throws.length)
      return 'First, everyone rolls to see who starts.';
    // The dice are the host's, whatever a player sends along.
    const action = chosen.type === 'roll' ? { ...chosen, entropy: freshEntropy() } : chosen;
    const result = applyAction(game.state, action);
    if (!result.ok) return result.error.message;
    game.state = result.state;
    game.events.push(...result.events);
    game.actions.push(action);
    this.save();
    this.members.forEach(({ link }, seat) =>
      link?.send({
        type: 'moved',
        events: this.eventsFor(seat, result.events),
        ...this.positionFor(seat),
      }),
    );
    // Nobody's time runs while the dice do.
    this.tick(action.type === 'roll' ? ROLL_MS[this.options.speed] : 0);
    return null;
  }

  private save(): void {
    const { replay, actions, state } = this.game!;
    if (state.phase.kind === 'gameOver') return this.onSave(null);
    this.onSave({
      version: 1,
      code: this.code,
      options: this.options,
      members: this.members.map(({ key, name, look }) => ({ key, name, look })),
      replay: { ...replay, actions },
    });
  }

  /** Plays for the bots until the game waits for people only, or is over. */
  private async runBots(): Promise<void> {
    if (this.running || this.game?.opening) return;
    this.running = true;
    try {
      while (!this.closed && this.game) {
        const { game } = this;
        const seats = this.seats();
        const seat = playersToAct(game.state.phase, game.state.activePlayer).find(
          (id) => seats[id]!.kind === 'bot' || this.clock.isLate(id),
        );
        if (seat === undefined) break;
        const bot = seats[seat]!;
        const late = bot.kind === 'person';
        const askedAt = game.actions.length;
        const input: Omit<BotInput, 'rng' | 'budget'> = {
          view: getPlayerView(game.state, seat),
          history: getVisibleEvents(game.events, seat),
          legal: getLegalActions(game.state, seat),
          personality: this.personalityOf(seat),
        };
        const seed = `${game.replay.seed}/move/${seat}/${askedAt}`;
        const [{ action }] = await Promise.all([
          this.decide(late, late ? STAND_IN : bot.level, input, seed),
          this.pause(this.pauseAfter(game.actions.at(-1))),
        ]);
        // Someone may have moved, come back or closed the room meanwhile.
        const stillBot = late ? this.clock.isLate(seat) : this.seats()[seat]?.kind === 'bot';
        if (this.game !== game || game.actions.length !== askedAt || !stillBot) continue;
        const problem = this.apply(action);
        if (problem !== null) throw new Error(problem);
      }
    } finally {
      this.running = false;
    }
  }

  /** A bot's move, or the least that has to be done for someone whose time is up. */
  private async decide(
    late: boolean,
    level: OpponentLevel,
    input: Omit<BotInput, 'rng' | 'budget'>,
    seed: string,
  ): Promise<{ action: Action }> {
    const quiet =
      late && QUIET_PHASES.includes(input.view.phase.kind) ? fallbackAction(input) : null;
    return quiet ? { action: quiet } : this.bots.decide(level, input, seed);
  }

  private pauseAfter(last: Action | undefined): number {
    const { speed } = this.options;
    if (!last) return PAUSE[speed];
    const show = last.type === 'roll' ? ROLL_MS[speed] : 0;
    return show + PAUSE[speed] * (PAUSE_SCALE[last.type] ?? 1);
  }

  private pause(milliseconds: number): Promise<void> {
    if (milliseconds <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.endPause = null;
        resolve();
      };
      const timer = setTimeout(done, milliseconds);
      this.endPause = done;
    });
  }
}
