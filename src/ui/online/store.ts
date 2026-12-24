import type { Look } from '../../shared/seating.ts';
import { playReplay } from '../../engine/index.ts';
import type { SavedRoom } from './host.ts';
import { cleanCode, cleanName } from './protocol.ts';

/** What this copy of the game remembers about playing online. */
const PLAYER_KEY = 'tidehold.player';
const ROOM_KEY = 'tidehold.room';
const LAST_CODE_KEY = 'tidehold.lastRoom';

export interface Player {
  name: string;
  /** Proves to a host that this is the same player as before. */
  key: string;
  /** What they chose last time. */
  look?: Look;
}

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Then it is asked again next time.
  }
};

export const loadPlayer = (): Player => {
  const stored = read(PLAYER_KEY) as Partial<Player> | null;
  const key = typeof stored?.key === 'string' && stored.key ? stored.key : crypto.randomUUID();
  return { name: cleanName(stored?.name), key, ...(stored?.look && { look: stored.look }) };
};
export const savePlayer = (player: Player): void => write(PLAYER_KEY, player);

export const loadLastCode = (): string => {
  const stored = read(LAST_CODE_KEY);
  return typeof stored === 'string' ? cleanCode(stored) : '';
};
export const saveLastCode = (code: string): void => write(LAST_CODE_KEY, code);

export const saveRoom = (room: SavedRoom | null): void => write(ROOM_KEY, room);

/** The host's unfinished game, played through again to be sure that it is sound. */
export const loadRoom = () => {
  const saved = read(ROOM_KEY) as SavedRoom | null;
  if (saved?.version !== 1) return null;
  try {
    if (!saved.members.every(({ look }) => look)) return null;
    const { state, events } = playReplay(saved.replay);
    return state.phase.kind === 'gameOver' ? null : { saved, state, events };
  } catch {
    return null;
  }
};
