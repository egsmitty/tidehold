import { expect, test, type Page } from '@playwright/test';
import { readReplay } from '../../src/ui/game/saves.ts';
import { fixRandomness, startGame, watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, SAVE_KEY, savedMoves } from './saves.ts';

/** The game as it is saved, played through: throws if any move in it breaks a rule. */
const savedGame = async (page: Page) => {
  const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  const result = readReplay(text ?? '');
  if (!result.ok) throw new Error(result.message);
  return result.game;
};
const movesAfter = async (page: Page, count: number) =>
  (await savedGame(page)).saved.actions.slice(count);
const tray = (page: Page, name: string) => page.locator('.tray button', { hasText: name }).first();
const myTurnAgain = (page: Page) =>
  expect
    .poll(
      async () => {
        const { state } = await savedGame(page);
        return state.activePlayer === 0 ? state.phase.kind : 'waiting';
      },
      { timeout: 60_000 },
    )
    .toMatch(/beforeRoll|actions|movingRobber/);

test('double-clicking Roll dice at Instant speed does not end the turn', async ({ page }) => {
  await fixRandomness(page, 4);
  await openWith(page, savedPositions().roll, 'instant');
  await resume(page);
  const before = await savedMoves(page);
  await tray(page, 'Roll dice').dblclick();
  await page.waitForTimeout(1000);
  const mine = (await movesAfter(page, before)).filter(({ player }) => player === 0);
  expect(mine.map(({ type }) => type)).toEqual(['roll']);
});

test('double-clicking End turn ends one turn, not two', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 5);
  await openWith(page, savedPositions().richTurn, 'instant');
  await resume(page);
  const before = await savedMoves(page);
  await tray(page, 'End turn').dblclick();
  await page.waitForTimeout(1500);
  const mine = (await movesAfter(page, before)).filter(
    ({ player, type }) => player === 0 && (type === 'endTurn' || type === 'roll'),
  );
  expect(mine.map(({ type }) => type)).toEqual(['endTurn']);
  expect(errors).toEqual([]);
});

test('every key at the wrong moment is harmless', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 6);
  const keys = [...'rebhkmtdcas1234?', 'Enter', 'Space', 'Escape', 'Tab', 'ArrowDown', 'Escape'];
  for (const position of ['robber', 'discard', 'stealing', 'market', 'botOffer', 'roll'] as const) {
    await page.goto('/');
    await page.evaluate(
      ([key, save]) => {
        localStorage.setItem(key!, save!);
        localStorage.setItem('tidehold.settings', '{"speed":"instant"}');
      },
      [SAVE_KEY, savedPositions()[position]],
    );
    await page.reload();
    await resume(page);
    for (const key of keys) await page.keyboard.press(key);
    await page.waitForTimeout(300);
    // Whatever the keys did, it was legal, and the game can still be left and picked up.
    await savedGame(page);
    await page.reload();
    await resume(page);
    await expect(page.locator('.tray')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('changing the speed during the opponents’ turns keeps the game whole', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 7);
  await openWith(page, savedPositions().richTurn, 'medium');
  await resume(page);
  await tray(page, 'End turn').click();
  for (const speed of ['Instant', 'Slow', 'Instant']) {
    await page.waitForTimeout(400);
    await page.getByRole('radio', { name: speed }).first().check({ force: true });
  }
  await myTurnAgain(page);
  expect(errors).toEqual([]);
});

test('a replay imported in mid-game takes over cleanly', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().richTurn, 'medium');
  await resume(page);
  await tray(page, 'End turn').click();
  await page.waitForTimeout(500); // A bot is thinking or moving.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByTestId('menu-import').setInputFiles({
    name: 'market.json',
    mimeType: 'application/json',
    buffer: Buffer.from(savedPositions().market),
  });
  const market = page.getByRole('dialog', { name: 'Market day' });
  await expect(market).toBeVisible();
  // Nothing from the game that was left may reach this one.
  await page.waitForTimeout(2000);
  await expect(market).toBeVisible();
  await market.getByRole('button', { name: 'Make no offer' }).click();
  const start = JSON.parse(savedPositions().market).actions;
  await expect
    .poll(async () => (await savedGame(page)).saved.actions.length)
    .toBeGreaterThan(start.length);
  expect((await savedGame(page)).saved.actions.slice(0, start.length)).toEqual(start);
  expect(errors).toEqual([]);
});

test('a page hidden during a bot’s turn picks up where it was', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 8);
  await openWith(page, savedPositions().richTurn, 'fast');
  await resume(page);
  await tray(page, 'End turn').click();
  await page.waitForTimeout(400);
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setWebLifecycleState', { state: 'frozen' });
  await new Promise((resolve) => setTimeout(resolve, 4000));
  await browser.send('Page.setWebLifecycleState', { state: 'active' });
  await myTurnAgain(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// BUG: there is one saved game, and "Start game" writes over it at once. Someone who comes back
// and clicks the wrong button loses a long game for good, without having been asked.
test.fail('starting a new game does not throw away the saved one unasked', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'instant');
  const before = await savedMoves(page);
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.waitForTimeout(500);
  const asked = await page.getByRole('dialog', { name: /saved|unfinished|replace|lose/i }).count();
  expect(asked > 0 || (await savedMoves(page)) === before).toBe(true);
});

// BUG: two tabs write to the same save, and the last one to move wins. Neither says anything.
test.fail('a second tab does not silently write over the game of the first', async ({ page }) => {
  await startGame(page);
  await expect(page.locator('[data-target]').first()).toBeVisible();
  await page.locator('[data-target]').first().click();
  await page.getByRole('button', { name: /^Confirm/ }).click();
  await expect.poll(() => savedMoves(page)).toBeGreaterThan(0);
  const other = await page.context().newPage();
  await startGame(other);
  await page.waitForTimeout(500);
  const warned = await page.getByRole('alert').or(page.getByRole('alertdialog')).count();
  expect(warned > 0 || (await savedMoves(page)) > 0).toBe(true);
});
