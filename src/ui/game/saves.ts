import { applyInPlace, boardProblem, createGame, isEntropy } from '../../engine/index.ts';
import {
  BOARD_TYPES,
  type Action,
  type Board,
  type BoardType,
  type GameConfig,
  type GameEvent,
  type GameState,
  type Replay,
} from '../../engine/types.ts';
import type { Personality } from '../../bots/index.ts';
import type { LEVEL_NAMES } from '../../shared/strings.ts';

export type OpponentLevel = keyof typeof LEVEL_NAMES;

export interface GameSetup {
  config: GameConfig;
  seed: string;
  /** One level per computer player, in seat order from seat 1. */
  opponents: OpponentLevel[];
  /** Their characters, in the same order. Without them the seed decides. */
  personalities?: Personality[];
}

/** A replay plus who was playing. Extra fields don't stop other tools reading it as a Replay. */
export interface SavedGame extends Replay {
  opponents: OpponentLevel[];
  personalities?: Personality[];
  /** Whether the roll-off has been seen. */
  begun?: boolean;
}

export interface RestoredGame {
  saved: SavedGame;
  state: GameState;
  events: GameEvent[];
}

/** Seats are given characters in this order, starting from a place that the seed decides. */
export const PERSONALITY_ORDER: Personality[] = ['expander', 'cityBuilder', 'army', 'balanced'];

const KEY = 'tidehold.autosave';
/** Names the open game that may write the autosave: the one opened last, in whichever tab. */
const OWNER_KEY = 'tidehold.autosave.owner';

/** `elsewhere` means that another tab has opened a game since, and this one no longer saves. */
export type SaveStatus = 'saved' | 'failed' | 'elsewhere';

/** Makes `owner` the only game that may save from now on. */
export const claimSave = (owner: string): void => {
  try {
    localStorage.setItem(OWNER_KEY, owner);
  } catch {
    // Saving will fail as well, and that is reported.
  }
};

export const saveGame = (saved: SavedGame, owner: string): SaveStatus => {
  try {
    const current = localStorage.getItem(OWNER_KEY);
    if (current !== null && current !== owner) return 'elsewhere';
    localStorage.setItem(KEY, JSON.stringify(saved));
    return 'saved';
  } catch {
    return 'failed';
  }
};

/** Removes the autosave, unless it belongs to a game opened since. */
export const forgetGame = (owner: string): void => {
  try {
    if (localStorage.getItem(OWNER_KEY) === owner) localStorage.removeItem(KEY);
  } catch {
    // Then there was nothing saved either.
  }
};

export type LoadResult = { ok: true; game: RestoredGame } | { ok: false; message: string } | null;

/** null when there is nothing saved. */
export const loadSavedGame = (): LoadResult => {
  let text: string | null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  return text === null ? null : readReplay(text);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const LEVELS: OpponentLevel[] = ['easy', 'medium', 'hard'];

const readConfig = (value: unknown): GameConfig | null => {
  if (!isObject(value) || !isObject(value.houseRules)) return null;
  const { playerCount, boardType, targetPoints, houseRules } = value;
  // Games saved before there was a Trade first rule were played without it.
  const { friendlyRobber, eventDeck, marketDay, tradeFirst = false } = houseRules;
  if (playerCount !== 3 && playerCount !== 4) return null;
  if (!BOARD_TYPES.includes(boardType as BoardType)) return null;
  if (typeof targetPoints !== 'number' || !Number.isInteger(targetPoints)) return null;
  if (targetPoints < 8 || targetPoints > 12) return null;
  if (
    typeof friendlyRobber !== 'boolean' ||
    typeof eventDeck !== 'boolean' ||
    typeof marketDay !== 'boolean' ||
    typeof tradeFirst !== 'boolean'
  )
    return null;
  return {
    playerCount,
    boardType: boardType as BoardType,
    ...(boardType === 'custom' && { customBoard: value.customBoard as Board }),
    targetPoints,
    houseRules: { friendlyRobber, eventDeck, marketDay, tradeFirst },
  };
};

const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });

/**
 * Checks a replay file and plays it through. Playing it is the real test: the engine rejects any
 * move that breaks a rule, so a file that gets through is a game that could have happened.
 */
export const readReplay = (
  text: string,
): { ok: true; game: RestoredGame } | { ok: false; message: string } => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('This file is not a saved game: it is not valid JSON.');
  }
  if (!isObject(data) || !('version' in data) || !('actions' in data))
    return fail('This file is not a saved game. Choose a .json file exported from this game.');
  if (data.version !== 1)
    return fail(`This replay uses format ${String(data.version)}, but only format 1 can be read.`);
  const config = readConfig(data.config);
  if (!config) return fail('The game options in this replay are missing or out of range.');
  if (config.boardType === 'custom') {
    const problem = boardProblem(config.customBoard);
    if (problem) return fail(`The board in this replay cannot be used. ${problem}`);
  }
  if (typeof data.seed !== 'string' || data.seed === '')
    return fail('This replay has no seed, so its board cannot be rebuilt.');
  const { entropy } = data;
  if (entropy !== undefined && !isEntropy(entropy))
    return fail('The recorded randomness in this replay is damaged.');
  if (!Array.isArray(data.actions)) return fail('This replay has no list of moves.');

  const count = config.playerCount - 1;
  const opponents = Array.isArray(data.opponents) ? data.opponents : Array(count).fill('medium');
  if (opponents.length !== count || !opponents.every((level) => LEVELS.includes(level)))
    return fail('The opponents in this replay do not match its number of players.');

  const { personalities } = data;
  if (
    personalities !== undefined &&
    (!Array.isArray(personalities) ||
      personalities.length !== count ||
      !personalities.every((name) => PERSONALITY_ORDER.includes(name)))
  )
    return fail('The opponents in this replay do not match its number of players.');

  const { state, events } = createGame(config, data.seed, entropy);
  for (const [index, action] of data.actions.entries()) {
    let problem: string | undefined;
    try {
      problem = isObject(action)
        ? applyInPlace(state, action as Action, events)?.message
        : 'it is not a move.';
    } catch {
      problem = 'it is damaged.';
    }
    if (problem !== undefined)
      return fail(`Move ${index + 1} of ${data.actions.length} cannot be played: ${problem}`);
  }
  const actions = data.actions as Action[];
  const begun = data.begun === true || actions.length > 0;
  return {
    ok: true,
    game: {
      saved: {
        version: 1,
        config,
        seed: data.seed,
        entropy,
        actions,
        opponents,
        ...(personalities && { personalities }),
        begun,
      },
      state,
      events,
    },
  };
};

const CUSTOM_BOARD_KEY = 'tidehold.customBoard';

export const saveCustomBoard = (board: Board): void => {
  try {
    localStorage.setItem(CUSTOM_BOARD_KEY, boardFile(board));
  } catch {
    // The board still works for this visit.
  }
};

/** The last board made in the editor, or null. */
export const loadCustomBoard = (): Board | null => {
  try {
    const result = readBoard(localStorage.getItem(CUSTOM_BOARD_KEY) ?? '');
    return result.ok ? result.board : null;
  } catch {
    return null;
  }
};

/** Board files are kept apart from replays by `kind`, so that importing the wrong one says so. */
export const boardFile = (board: Board): string =>
  JSON.stringify({ kind: 'tidehold-board', version: 1, board });

export const readBoard = (
  text: string,
): { ok: true; board: Board } | { ok: false; message: string } => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('This file is not a board: it is not valid JSON.');
  }
  if (!isObject(data) || data.kind !== 'tidehold-board')
    return fail('This file is not a board. Choose a .json file exported from the board editor.');
  if (data.version !== 1)
    return fail(`This board uses format ${String(data.version)}, but only format 1 can be read.`);
  const board = data.board as Board;
  const problem = boardProblem(board);
  return problem ? fail(`This board cannot be used. ${problem}`) : { ok: true, board };
};
