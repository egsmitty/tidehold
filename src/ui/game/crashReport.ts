import { loadSavedGame } from './saves.ts';

/** The saved game plus the error. Like any bug report, it can be imported as a replay. */
export const crashReport = (error: unknown): string => {
  const saved = loadSavedGame();
  const problems = [error instanceof Error ? (error.stack ?? error.message) : String(error)];
  return JSON.stringify({ ...(saved?.ok && saved.game.saved), problems });
};
