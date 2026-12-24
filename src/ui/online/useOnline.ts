import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { GameConfig } from '../../engine/types.ts';
import { createBotClient } from '../../worker/client.ts';
import type { Speed } from '../game/settings.ts';
import { RoomClient, type RoomState } from './client.ts';
import { RoomHost, type RoomOptions } from './host.ts';
import { localLink } from './localLink.ts';
import { joinRoom, openRoom } from './peer.ts';
import { newCode, type ToHost, type ToPlayer } from './protocol.ts';
import { loadRoom, saveLastCode, saveRoom, type Player } from './store.ts';

export interface Session {
  client: RoomClient;
  /** Only on the computer that runs the room. */
  host: RoomHost | null;
  end(): void;
}

const FIRST_OPTIONS: RoomOptions = {
  config: {
    playerCount: 4,
    boardType: 'randomAll',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
  } satisfies GameConfig,
  botLevel: 'medium',
  coach: true,
};
const CODE_TRIES = 5;

/** Makes a room on this computer, or opens the one that was left in the middle of a game. */
const hostRoom = async ({ name, look }: Player, reopen: boolean): Promise<Session> => {
  const restored = reopen ? loadRoom() : null;
  let room: RoomHost | null = null;
  let code = restored?.saved.code ?? newCode();
  let door = await openRoom(code, (link) => room?.connect(link));
  for (let i = 1; door === 'taken' && !restored && i < CODE_TRIES; i++) {
    code = newCode();
    door = await openRoom(code, (link) => room?.connect(link));
  }
  if (door === 'taken')
    throw new Error('This room is still open somewhere else. Close it there, or wait a minute.');
  const opened = door;
  const bots = createBotClient();
  const host = new RoomHost(
    code,
    restored?.saved.options ?? FIRST_OPTIONS,
    bots,
    saveRoom,
    restored ?? undefined,
  );
  room = host;
  // The host plays through the same messages as everyone else, only without a network.
  const key = restored?.saved.members[0]?.key ?? crypto.randomUUID();
  const connect = async () => {
    const [mine, theirs] = localLink<ToHost, ToPlayer>();
    host.connect(theirs);
    return mine;
  };
  const client = new RoomClient(connect, { name, key, ...(look && { look }) }, createBotClient);
  return {
    client,
    host,
    end: () => {
      client.leave();
      host.close();
      // Leaves the goodbye a moment to arrive.
      setTimeout(() => opened.close(), 500);
    },
  };
};

const enterRoom = (code: string, me: Player): Session => {
  saveLastCode(code);
  const client = new RoomClient(() => joinRoom(code), me, createBotClient);
  return { client, host: null, end: () => client.leave() };
};

const NEVER = () => () => undefined;
const NOTHING = () => null;

/** What the screen should know about the room, kept up to date. */
export const useRoomState = (session: Session | null): RoomState | null =>
  useSyncExternalStore<RoomState | null>(
    session?.client.subscribe ?? NEVER,
    session?.client.getSnapshot ?? NOTHING,
  );

/** The online room this copy of the game is in, if any. */
export const useOnline = (speed: Speed) => {
  const [session, setSession] = useState<Session | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Session | null>(null);

  const enter = useCallback((next: Session | null) => {
    current.current?.end();
    current.current = next;
    setSession(next);
  }, []);
  useEffect(() => () => current.current?.end(), []);
  useEffect(() => session?.host?.setSpeed(speed), [session, speed]);

  return {
    session,
    opening,
    error,
    create: async (player: Player, reopen = false) => {
      setError(null);
      setOpening(true);
      try {
        enter(await hostRoom(player, reopen));
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : String(problem));
      } finally {
        setOpening(false);
      }
    },
    join: (code: string, player: Player) => {
      setError(null);
      enter(enterRoom(code, player));
    },
    leave: () => enter(null),
  };
};
export type Online = ReturnType<typeof useOnline>;
