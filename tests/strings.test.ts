import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  DEV_CARD_EFFECTS,
  DEV_CARD_NAMES,
  GAME_TITLE,
  PLAYER_NAMES,
  RESOURCE_NAMES,
  SHORTCUTS,
} from '../src/shared/strings.ts';

const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
  .map((file) => ({
    file: file.replaceAll('\\', '/'),
    text: readFileSync(join('src', file), 'utf8'),
  }));

it('keeps the name of the game in one place', () => {
  expect(sources.filter(({ text }) => text.includes(GAME_TITLE)).map(({ file }) => file)).toEqual([
    'shared/strings.ts',
  ]);
  // The page has it too, for the moment before the script runs.
  expect(readFileSync('index.html', 'utf8')).toContain(`<title>${GAME_TITLE}</title>`);
});

it('calls the resources what the owner calls them', () => {
  expect(Object.values(RESOURCE_NAMES)).toEqual(['wood', 'brick', 'sheep', 'wheat', 'rock']);
});

it('names four different players', () => {
  expect(new Set(PLAYER_NAMES).size).toBe(4);
});

it('explains every development card under its own name', () => {
  expect(new Set(Object.values(DEV_CARD_NAMES)).size).toBe(5);
  expect(Object.keys(DEV_CARD_EFFECTS)).toEqual(Object.keys(DEV_CARD_NAMES));
  expect(new Set(Object.values(DEV_CARD_EFFECTS)).size).toBe(5);
});

it('lists every shortcut once, and only keys that the game listens to', () => {
  const keys = SHORTCUTS.flatMap((group) => group.keys.map(([key]) => key));
  expect(new Set(keys).size).toBe(keys.length);
  const game = sources.find(({ file }) => file === 'ui/screens/Game.tsx')!.text;
  const handlers = /useShortcuts\(\{([\s\S]*?)\n {2}\}\);/.exec(game)![1]!;
  const listens = new Set([...handlers.matchAll(/^ {4}'?([^':\s]| |\w+)'?:/gm)].map((m) => m[1]));
  const named: Record<string, string> = { Space: ' ', Esc: 'Escape' };
  // The board moves the focus with the arrow keys itself.
  for (const key of keys.filter((key) => key !== 'Arrows'))
    expect(listens, key).toContain(named[key] ?? (key.length === 1 ? key.toLowerCase() : key));
});
