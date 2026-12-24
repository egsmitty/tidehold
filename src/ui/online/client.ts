import { seatPlayers } from '../../shared/seating.ts';
import type { BotClient } from '../game/controller.ts';
import { OnlineGame } from './game.ts';
import {
  PROTOCOL,
  type Link,
  type Refusal,
  type RoomInfo,
  type ToHost,
  type ToPlayer,
} from './protocol.ts';

export type PlayerLink = Link<ToHost, ToPlayer>;

export interface RoomState {
  /** `lost`: the connection dropped and is being made again. */
  status: 'joining' | 'joined' | 'lost' | 'refused' | 'closed';
  /** Why it ended, in words. */
  message: string | null;
  room: RoomInfo | null;
  game: OnlineGame | null;
}

const REFUSALS: Record<Refusal, string> = {
  version: 'The host has another version of the game. Both of you need the same one.',
  full: 'This room is full.',
  playing: 'This room is in the middle of a game.',
  removed: 'The host removed you from the room.',
};
const RETRY_MS = 3000;
/** A first attempt that fails is usually a wrong code, so it doesn't go on forever. */
const FIRST_TRIES = 2;

/** One player's place in a room: joins, comes back after a lost connection, and holds the game. */
export class RoomClient {
  private state: RoomState = { status: 'joining', message: null, room: null, game: null };
  private readonly watchers = new Set<() => void>();
  private link: PlayerLink | null = null;
  private gameId: number | null = null;
  private tries = 0;
  private done = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private readonly connect: () => Promise<PlayerLink>;
  private readonly me: { name: string; key: string };
  private readonly makeAdviser: () => BotClient;

  constructor(
    connect: () => Promise<PlayerLink>,
    me: { name: string; key: string },
    makeAdviser: () => BotClient,
  ) {
    this.connect = connect;
    this.me = me;
    this.makeAdviser = makeAdviser;
    void this.open();
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  };
  readonly getSnapshot = (): RoomState => this.state;

  /** Gives up the seat. A bot takes it over if a game is running. */
  leave(): void {
    this.link?.send({ type: 'leave' });
    // The message needs a moment to get out before the line is cut.
    const { link } = this;
    setTimeout(() => link?.close(), 200);
    this.stop();
  }

  private stop(): void {
    this.done = true;
    this.link = null;
    clearTimeout(this.retry);
    this.state.game?.dispose();
  }

  private update(change: Partial<RoomState>): void {
    this.state = { ...this.state, ...change };
    this.watchers.forEach((watcher) => watcher());
  }

  private async open(): Promise<void> {
    this.tries++;
    let link: PlayerLink;
    try {
      link = await this.connect();
    } catch (error) {
      if (this.done) return;
      const reason = error instanceof Error ? error.message : String(error);
      if (this.state.room === null && this.tries >= FIRST_TRIES) this.end('refused', reason);
      else this.retry = setTimeout(() => void this.open(), RETRY_MS);
      return;
    }
    if (this.done) return link.close();
    this.link = link;
    link.listen(
      (message) => this.link === link && this.hear(message),
      () => {
        if (this.done || this.link !== link) return;
        this.link = null;
        this.update({ status: 'lost' });
        this.retry = setTimeout(() => void this.open(), RETRY_MS);
      },
    );
    link.send({ type: 'hello', protocol: PROTOCOL, ...this.me });
  }

  private end(status: 'refused' | 'closed', message: string): void {
    this.stop();
    this.update({ status, message });
  }

  private hear(message: ToPlayer): void {
    const { game, room } = this.state;
    switch (message.type) {
      case 'room': {
        const { seats, colors, playing } = message.room;
        seatPlayers(
          seats.map(({ name }) => name),
          colors,
        );
        game?.setRoom(message.room);
        // The table is put away once the host brings everyone back to the room.
        if (!playing) game?.dispose();
        this.update({
          status: 'joined',
          room: message.room,
          ...(!playing && { game: null }),
        });
        return;
      }
      case 'game': {
        if (game && this.gameId === message.game) return game.catchUp(message);
        game?.dispose();
        this.gameId = message.game;
        const send = (action: Parameters<OnlineGame['act']>[0]) =>
          this.link?.send({ type: 'act', action });
        this.update({
          game: new OnlineGame(message, room!, message.fresh, send, this.makeAdviser),
        });
        return;
      }
      case 'moved':
        return game?.receive(message);
      case 'turnedDown':
        return game?.refused(message.message);
      case 'refused':
        return this.end('refused', REFUSALS[message.reason]);
      case 'closed':
        return this.end('closed', 'The host closed the room.');
      case 'ping':
        return;
    }
  }
}
