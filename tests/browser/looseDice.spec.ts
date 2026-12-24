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
  for (const name of ['3-flying', '4-flying', '5-stopping', '6-gathered']) {
    await photo(page, name);
    await page.waitForTimeout(name === '5-stopping' ? 750 : 250);
  }
  await expect(page.locator('.throws')).toHaveCount(0, { timeout: 8000 });
  expect(await savedMoves(page)).toBe(moves + 1);
  await expect(page.locator('.dice .dice-pair')).toHaveAttribute('data-hidden', 'false');
  expect(errors).toEqual([]);
});

test('neither the hand nor a hard throw gets the dice over the edge', async ({ page }) => {
  const { at } = await open(page, 'fast');
  /** How far anything of the dice sticks out over the outline at worst, from now on. */
  await page.evaluate(() => {
    const seen = { out: -Infinity, frames: 0 };
    (window as unknown as { seen: typeof seen }).seen = seen;
    const look = () => {
      const sea = document.querySelector('.sea')!.getBoundingClientRect();
      const dice = document.querySelectorAll(
        ".loose-dice[data-held='true'] .cube-side, .is-flung .cube-side",
      );
      for (const side of dice) {
        const box = side.getBoundingClientRect();
        seen.out = Math.max(
          seen.out,
          sea.left - box.left,
          sea.top - box.top,
          box.right - sea.right,
          box.bottom - sea.bottom,
        );
      }
      if (dice.length > 0) seen.frames++;
      requestAnimationFrame(look);
    };
    look();
  });
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  // Far over every edge of the table, and then thrown up and out.
  for (const [x, y] of [
    [5, 700],
    [5, 5],
    [1270, 5],
    [1270, 700],
  ] as const)
    await page.mouse.move(x, y, { steps: 6 });
  await photo(page, 'corner');
  await page.mouse.move(1270, 5, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('.throw.is-flung')).toHaveCount(2);
  await expect(page.locator('.throws')).toHaveCount(0, { timeout: 8000 });
  const seen = await page.evaluate(
    () => (window as unknown as { seen: { out: number; frames: number } }).seen,
  );
  expect(seen.frames).toBeGreaterThan(20);
  // The outline lies 8 pixels inside the edge.
  expect(seen.out).toBeLessThanOrEqual(-8);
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
