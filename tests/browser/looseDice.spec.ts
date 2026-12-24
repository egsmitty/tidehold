import { expect, test, type Page } from '@playwright/test';
import { watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, savedMoves } from './saves.ts';

const dice = (page: Page) => page.locator('.loose-dice');
const middle = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const open = async (page: Page, speed = 'medium') => {
  await openWith(page, savedPositions().roll, speed);
  await resume(page);
  await expect(dice(page)).toBeVisible();
  // The sign that says whose turn it is goes at the first press.
  await page.waitForTimeout(500);
  return { moves: await savedMoves(page), at: await middle(page, '.loose-dice') };
};
const photo = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });

test('the dice can be picked up, put back, and thrown across the table', async ({ page }) => {
  const errors = watchForErrors(page);
  const { moves, at } = await open(page);
  await photo(page, '1-waiting');

  // Picked up, shaken and put down again: nothing is rolled.
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 160, at.y - 120, { steps: 8 });
  await expect(dice(page)).toHaveAttribute('data-held', 'true');
  await photo(page, '2-held');
  await page.mouse.move(at.x + 6, at.y - 4, { steps: 8 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(dice(page)).toHaveAttribute('data-held', 'false');
  expect(await savedMoves(page)).toBe(moves);

  // Thrown: they leave the hand where it let go, and there is exactly one roll.
  await page.mouse.down();
  await page.mouse.move(at.x + 90, at.y - 60, { steps: 4 });
  await page.mouse.move(at.x + 320, at.y - 190, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.throw.is-flung')).toHaveCount(2);
  await expect(dice(page)).toHaveCount(0);
  for (const name of ['3-flying', '4-flying', '5-flying', '6-lying']) {
    await photo(page, name);
    await page.waitForTimeout(name === '5-flying' ? 500 : 90);
  }
  await expect(page.locator('.throws')).toHaveCount(0, { timeout: 8000 });
  expect(await savedMoves(page)).toBe(moves + 1);
  await expect(page.locator('.dice .dice-pair')).toHaveAttribute('data-hidden', 'false');
  expect(errors).toEqual([]);
});

test('a click on the dice rolls them, and so do the button and the key', async ({ page }) => {
  const { moves, at } = await open(page);
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('.throw.is-flung')).toHaveCount(2);
  await expect.poll(() => savedMoves(page)).toBe(moves + 1);

  for (const roll of [
    () => page.locator('.tray button', { hasText: 'Roll dice' }).click(),
    () => page.keyboard.press('r'),
  ]) {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/');
    await resume(page);
    await expect(dice(page)).toBeVisible();
    await roll();
    await expect(page.locator('.throw.is-flung')).toHaveCount(2);
    await expect(dice(page)).toHaveCount(0);
  }
});

test('at Instant and without motion the dice can be thrown as well', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { moves, at } = await open(page, 'instant');
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 250, at.y - 100, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => savedMoves(page)).toBe(moves + 1);
  await expect(dice(page)).toHaveCount(0);
});
