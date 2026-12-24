import type { Personality } from '../../bots/index.ts';
import type { Action, GameConfig, GameEvent, PlayerId, PlayerView } from '../../engine/types.ts';
import type { Look } from '../../shared/seating.ts';
import type { EmoteId } from '../emotes/emotes.ts';
import type { OpponentLevel } from '../game/saves.ts';
import type { Speed } from '../game/settings.ts';
import type { Running, TurnLimit } from './clock.ts';

/** Goes up whenever copies of the game stop understanding each other. */
export const PROTOCOL = 3;

export type Seat =
  /** `here` is false while their connection is down. */
  | { kind: 'person'; name: string; here: boolean }
  | { kind: 'bot'; name: string; level: OpponentLevel; personality: Personality };

/** What everyone in a room can see. */
export interface RoomInfo {
  code: string;
  config: GameConfig;
  /** Fills the seats that nobody takes. */
  botLevel: OpponentLevel;
  /** How fast the game goes on every screen. Only the host sets it. */
  speed: Speed;
  /** Seconds for a turn, or 0. Only the host sets it. */
  turnLimit: TurnLimit;
  playing: boolean;
  /** In seat order, starting with the reader. */
  seats: Seat[];
  /** The color and emblem of each of `seats`. No two have the same color or the same emblem. */
  looks: Look[];
  /** Which of `seats` is the host. */
  host: number;
}

/** From a player to the host. */
export type ToHost =
  | { type: 'hello'; protocol: number; name: string; key: string; look?: Look }
  | { type: 'look'; look: Look }
  | { type: 'emote'; emote: EmoteId }
  /** In the roll-off, when it is their turn. */
  | { type: 'throw' }
  /** They have seen who goes first. */
  | { type: 'ready' }
  | { type: 'act'; action: Action }
  | { type: 'leave' }
  | { type: 'ping' };

/** A position, with the seats turned so that the reader has seat 0. */
export interface Position {
  view: PlayerView;
  legal: Action[];
}

export type Refusal = 'version' | 'full' | 'playing' | 'removed';

/** From the host to a player. */
export type ToPlayer =
  | { type: 'room'; room: RoomInfo }
  | { type: 'refused'; reason: Refusal }
  /** The whole game so far: at the start, and for whoever comes back. */
  | ({ type: 'game'; game: number; events: GameEvent[]; fresh: boolean; thrown: number } & Position)
  /** How many dice of the roll-off have been thrown so far. */
  | { type: 'thrown'; count: number }
  | ({ type: 'moved'; events: GameEvent[] } & Position)
  | { type: 'emote'; player: PlayerId; emote: EmoteId }
  /** Whose time is running and how much is left, or null while nobody's is. */
  | { type: 'clock'; clock: Running | null }
  /** A move the rules don't allow. */
  | { type: 'turnedDown'; message: string }
  /** The host closed the room. */
  | { type: 'closed' }
  | { type: 'ping' };

/** One end of a connection. Messages arrive whole and in order. */
export interface Link<Out, In> {
  send(message: Out): void;
  /** Set by the owner. Messages that came earlier are delivered then. */
  listen(onMessage: (message: In) => void, onClose: () => void): void;
  close(): void;
}

export const LONGEST_NAME = 14;

/** Letters, digits and a few signs, on one line and not too long; empty when nothing is left. */
export const cleanName = (name: unknown): string =>
  typeof name === 'string'
    ? [
        ...name
          .replace(/[^\p{L}\p{M}\p{N}\p{C}\s_'’.-]/gu, '')
          .replace(/[\p{C}\s]+/gu, ' ')
          .trim(),
      ]
        .slice(0, LONGEST_NAME)
        .join('')
        .trim()
    : '';

/** Without letters and digits that are easily mixed up. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;

export const newCode = (): string =>
  Array.from(
    crypto.getRandomValues(new Uint32Array(CODE_LENGTH)),
    (n) => CODE_LETTERS[n % CODE_LETTERS.length],
  ).join('');

export const cleanCode = (text: string): string =>
  [...text.toUpperCase()]
    .filter((c) => CODE_LETTERS.includes(c))
    .join('')
    .slice(0, CODE_LENGTH);
