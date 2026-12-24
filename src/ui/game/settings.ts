import { SPEED_NAMES } from '../../shared/strings.ts';

export type Speed = keyof typeof SPEED_NAMES;
export const SPEEDS = (Object.keys(SPEED_NAMES) as Speed[]).map((value) => ({
  value,
  label: SPEED_NAMES[value],
}));

/** Help at the table: the tutorial explains the game, the coach how to play it well. */
export type Guide = 'off' | 'tutorial' | 'coach';

export interface Settings {
  speed: Speed;
  sound: boolean;
  /** Adds to the system preference; it can't turn that preference off. */
  reducedMotion: boolean;
  /** Big moments, such as a theft, take the whole screen for a second. */
  drama: boolean;
  /** Turns down every offer from a computer player without asking. */
  noTrades: boolean;
  /** Faces that the others at the table make. */
  emotes: boolean;
  showPips: boolean;
  guide: Guide;
  /** Beside the board: the log, or who has how many points. */
  log: boolean;
  studyMode: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  speed: 'medium',
  sound: false,
  reducedMotion: false,
  drama: true,
  noTrades: false,
  emotes: true,
  showPips: false,
  guide: 'off',
  log: false,
  studyMode: false,
};

const KEY = 'tidehold.settings';
const GUIDES: Guide[] = ['off', 'tutorial', 'coach'];

/** Stored settings may be missing, damaged or from an older version, so each field is checked. */
export const loadSettings = (): Settings => {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
    const result = { ...DEFAULT_SETTINGS };
    if (!stored) return result;
    for (const key of [
      'sound',
      'noTrades',
      'reducedMotion',
      'drama',
      'emotes',
      'showPips',
      'log',
      'studyMode',
    ] as const) {
      if (typeof stored[key] === 'boolean') result[key] = stored[key];
    }
    // Medium used to be called normal.
    if (stored.speed === 'normal') stored.speed = 'medium';
    const speed = SPEEDS.find(({ value }) => value === stored.speed);
    if (speed) result.speed = speed.value;
    if (GUIDES.includes(stored.guide as Guide)) result.guide = stored.guide as Guide;
    return result;
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const saveSettings = (settings: Settings): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be full or blocked. The settings still apply until the page closes.
  }
};
