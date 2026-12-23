import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fixRandomness, watchForErrors } from './player.ts';

test('make a board, save it to a file, and play on it', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 2);
  await page.goto('/');
  await page.getByRole('radio', { name: 'Create your own' }).click();

  // Hex 9 is the classic desert. Making it forest leaves the robber nowhere to stand.
  const use = page.getByRole('button', { name: 'Use this board' });
  const center = page.locator('[data-target="9"]');
  await page.getByRole('button', { name: 'forest', exact: true }).click();
  await center.click();
  await expect(use).toHaveAttribute('aria-disabled', 'true');
  await expect(use).toHaveAccessibleDescription('1 tile needs a number.');
  await page.getByRole('radio', { name: 'Numbers' }).check();
  await page.getByRole('button', { name: '8', exact: true }).click();
  await center.click();
  await expect(use).toHaveAccessibleDescription(/desert/);

  // The rest with the keyboard: a desert in the first tile, and no harbor at the first spot.
  await page.getByRole('radio', { name: 'Land' }).check();
  await page.getByRole('button', { name: 'desert', exact: true }).press('Enter');
  await page.locator('[data-target="0"]').press('Enter');
  await expect(use).not.toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('radio', { name: 'Harbors' }).check();
  await page.getByRole('button', { name: /remove/ }).press('Enter');
  await page.locator('[data-target]').first().press('Enter');
  await expect(page.getByText(/Differs from the base game/)).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export board' }).click();
  const { board } = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  expect(board.hexes[9]).toEqual({ terrain: 'forest', number: 8 });
  expect(board.hexes[0]).toEqual({ terrain: 'desert', number: null });
  expect(board.harbors).toHaveLength(8);

  await use.click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByRole('button', { name: 'Start placing' }).click();
  await expect(page.locator('.game')).toBeVisible();
  expect(errors).toEqual([]);
});
