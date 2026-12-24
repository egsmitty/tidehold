import { expect, test } from '@playwright/test';
import { watchForErrors } from './player.ts';

test.use({ storageState: { cookies: [], origins: [] } });
const start = { name: 'Start game' };

test('the game opens with an animation that ends by itself, and not again on a reload', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await expect(page.locator('.splash')).toBeVisible();
  await expect(page.locator('.splash')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', start)).toBeVisible();
  await expect(page.locator('.splash')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a click skips it without pressing what lies behind it', async ({ page }) => {
  await page.goto('/');
  await page.locator('.splash').click({ position: { x: 1000, y: 60 } });
  await expect(page.locator('.splash')).toHaveCount(0, { timeout: 1500 });
  await expect(page.getByRole('button', start)).toBeVisible();
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' } as object);
  test('it is left out', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', start)).toBeVisible();
    await expect(page.locator('.splash')).toHaveCount(0);
  });
});

for (const width of [1000, 1024, 1100, 1200, 1280])
  test(`at ${width} wide the development cards keep their place`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/');
    await page.locator('.splash').click();
    await page.getByRole('button', start).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Start placing' }).click();
    await page.locator('.game-start').click();
    // What sticks out of the box would lie under the building buttons.
    const spill = await page
      .locator('.dev-cards')
      .evaluate((box) => box.scrollWidth - box.clientWidth);
    expect(spill).toBeLessThanOrEqual(0);
  });
