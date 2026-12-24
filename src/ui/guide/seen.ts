/** Which lessons have been read. Kept in the browser, so that a tutorial can go on another day. */
const KEY = 'tidehold.lessons';

export const loadSeen = (): string[] => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

export const saveSeen = (seen: readonly string[]): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // Without storage the lessons start again next time.
  }
};
