import { expect, test, type Page } from '@playwright/test';
import {
  applyInPlace,
  createGame,
  getLegalActions,
  nextInt,
  playersToAct,
  robberSpots,
} from '../../src/engine/index.ts';
import type { Action, GameConfig } from '../../src/engine/index.ts';
import { readReplay } from '../../src/ui/game/saves.ts';
import { fixRandomness, playUntil, rollForFirst, watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, SAVE_KEY } from './saves.ts';

const readGame = (text: string) => {
  const result = readReplay(text);
  if (!result.ok) throw new Error(result.message);
  return result.game;
};
const savedGame = async (page: Page) => {
  const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  return text === null ? null : readGame(text);
};

test('a whole game with three players, random tiles and every house rule', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 21);
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Instant' }).check();
  await page.getByRole('checkbox', { name: /Show how good/ }).check();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('radio', { name: '2', exact: true }).check();
  for (const easy of await page.getByRole('radio', { name: 'Easy' }).all()) await easy.check();
  await page.getByRole('radio', { name: 'Random tiles', exact: true }).check();
  for (const rule of [/^Friendly robber/, /^Event deck/, /^Market day/, /^Trade first/])
    await page.getByRole('checkbox', { name: rule }).check();
  for (let points = 10; points > 8; points--)
    await page.getByRole('button', { name: 'Less points to win' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await rollForFirst(page);

  expect((await savedGame(page))!.saved.config).toEqual({
    playerCount: 3,
    boardType: 'randomTiles',
    targetPoints: 8,
    houseRules: { friendlyRobber: true, eventDeck: true, marketDay: true, tradeFirst: true },
  });

  const victory = page.getByRole('heading', { level: 1, name: /won$/ });
  await playUntil(page, () => victory.isVisible());
  // A finished game stays saved until the next one starts.
  const game = await savedGame(page);
  expect(game!.state.phase.kind).toBe('gameOver');
  const rolls = game!.events.filter((event) => event.type === 'rolled');
  expect(rolls.length).toBeGreaterThan(8);
  const firstDeck = rolls.slice(0, 30).map((event) => event.dice.join());
  expect(new Set(firstDeck).size).toBe(firstDeck.length);
  expect(errors).toEqual([]);
});

/** A game played at random up to the human's first 7, with some hexes closed to the robber. */
const friendlySeven = () => {
  const config: GameConfig = {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: true, eventDeck: false, marketDay: false, tradeFirst: false },
  };
  const rng = { state: 3 };
  for (let game = 0; ; game++) {
    const seed = `friendly-${game}`;
    const { state } = createGame(config, seed);
    const actions: Action[] = [];
    while (actions.length < 150 && state.phase.kind !== 'discarding') {
      const spots = robberSpots(state, 0);
      if (state.phase.kind === 'movingRobber' && state.activePlayer === 0 && spots.length < 14) {
        const opponents = ['easy', 'easy', 'easy'];
        return { spots, save: JSON.stringify({ version: 1, config, seed, actions, opponents }) };
      }
      const legal = getLegalActions(state, playersToAct(state.phase, state.activePlayer)[0]!);
      const action = legal[nextInt(rng, legal.length)]!;
      const problem = applyInPlace(state, action, []);
      if (problem) throw new Error(problem.message);
      actions.push(action);
    }
  }
};

test('under the friendly robber, only hexes away from poor players can be picked', async ({
  page,
}) => {
  const { spots, save } = friendlySeven();
  await openWith(page, save, 'instant');
  await resume(page);
  await expect(page.locator('[data-target]')).toHaveCount(spots.length);
  await page.locator('[data-target]').first().click();
  await page.getByRole('button', { name: /^Confirm/ }).click();
  await expect
    .poll(async () => (await savedGame(page))!.state.robber)
    .not.toBe(readGame(save).state.robber);
  expect(spots).toContain((await savedGame(page))!.state.robber);
});

test('market day opens the trade window, and one offer uses up the go', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().market, 'instant');
  await resume(page);
  const market = page.getByRole('dialog', { name: 'Market day' });
  await expect(market).toBeVisible();
  await expect(page.getByRole('log')).toContainText('Market day');
  await market.getByRole('button', { name: 'Make no offer' }).click();
  await expect(market).toBeHidden();
  await expect
    .poll(async () => {
      const phase = (await savedGame(page))!.state.phase;
      return phase.kind === 'marketDay' && phase.queue.includes(0);
    })
    .toBe(false);
  expect(errors).toEqual([]);
});
