import { expect, it } from 'vitest';
import { GAME_TITLE } from './strings.ts';

it('has a title', () => {
  expect(GAME_TITLE.length).toBeGreaterThan(0);
});
