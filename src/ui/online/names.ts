import { LONGEST_NAME, cleanName } from './protocol.ts';

const SHORTEST_NAME = 2;
/** What the game itself calls someone at the table. */
const RESERVED = ['you', 'bot', 'guest', 'host'];
/** Rude words. The first list counts anywhere, the second at the start of a word, the third alone. */
const ANYWHERE = ['fuck', 'nigger', 'nigga', 'faggot'];
const AT_START = ['shit', 'bitch', 'cunt', 'whore', 'slut', 'retard', 'nazi', 'hitler', 'rapist'];
const ALONE = ['dick', 'cock', 'pussy', 'penis', 'rape', 'fag', 'asshole'];
const LOOKALIKES: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
};

const isRude = (name: string): boolean => {
  const plain = name.toLowerCase().replace(/[013457]/g, (digit) => LOOKALIKES[digit]!);
  const words = plain.split(/[^\p{L}]+/u);
  const joined = words.join('');
  return (
    ANYWHERE.some((word) => joined.includes(word)) ||
    words.some((word) => ALONE.includes(word) || AT_START.some((rude) => word.startsWith(rude)))
  );
};

/** What is wrong with a name, in words for the person who typed it; null when it will do. */
export const nameProblem = (typed: string): string | null => {
  const name = cleanName(typed);
  if (name === '') return 'Type a name to go on.';
  if (name.length < SHORTEST_NAME) return `Use at least ${SHORTEST_NAME} characters.`;
  if (!/\p{L}/u.test(name)) return 'Use at least one letter.';
  if (RESERVED.includes(name.toLowerCase()))
    return 'The game already uses that name. Pick another.';
  if (isRude(name)) return 'Pick a friendlier name.';
  return null;
};

/** While typing: leaves out what a name can't have, but keeps a space at the end. */
export const typedName = (text: string): string =>
  (cleanName(text) + (/\S\s$/.test(text) ? ' ' : '')).slice(0, LONGEST_NAME);
