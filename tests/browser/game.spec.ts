import { expect, test } from '@playwright/test';
import { fixRandomness, playUntil, startGame, watchForErrors } from './player.ts';

test('a whole game, from the new-game screen to victory', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 11);
  await startGame(page, { target: 8 });

  const victory = page.getByRole('heading', { level: 1, name: /won$/ });
  const turns = await playUntil(page, () => victory.isVisible());

  expect(turns).toBeGreaterThan(3);
  await expect(page.getByRole('table', { name: 'Points' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Dice, \d+ rolls$/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Resources gained' })).toBeVisible();
  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(page.getByRole('button', { name: 'Roll for first' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a reloaded game resumes where it stopped', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 5);
  await startGame(page);
  let checks = 0;
  const roll = page.locator('.tray button:not([aria-disabled])', { hasText: 'Roll dice' });
  await playUntil(page, async () => (await roll.isVisible()) && ++checks > 3);

  const summary = async () => ({
    hand: await page.getByRole('region', { name: /^Your hand/ }).innerText(),
    opponents: await page.getByRole('region', { name: 'Opponents' }).innerText(),
    log: await page.getByRole('log').innerText(),
  });
  const before = await summary();
  await page.reload();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(roll).toBeVisible();
  expect(await summary()).toEqual(before);

  // The resumed game can still be played.
  await roll.click();
  await expect(roll).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('setup and a first turn with the keyboard alone', async ({ page }) => {
  await fixRandomness(page, 3);
  await startGame(page);
  const spot = page.locator('[data-target]:focus');
  const rollIsReady = page.locator('.tray button:not([aria-disabled])', { hasText: 'Roll dice' });
  for (let placed = 0; placed < 4; placed++) {
    await expect(spot).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Confirm/ })).toBeVisible();
    // Esc takes the choice back, so nothing has been built yet.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /^Confirm/ })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Confirm/ })).toHaveCount(0);
  }
  // Opponents may make offers before our first roll.
  await expect(async () => {
    await page.keyboard.press('d');
    await expect(rollIsReady).toBeVisible({ timeout: 200 });
  }).toPass();
  await page.keyboard.press('r');
  await expect(page.locator('.dice')).toBeVisible();
  await page.keyboard.press('?');
  await expect(page.getByRole('tab', { name: 'Shortcuts', selected: true })).toBeVisible();
});

test('a disabled button gives its reason on focus', async ({ page }) => {
  await fixRandomness(page, 3);
  await startGame(page);
  const endTurn = page.getByRole('button', { name: /^End turn/ });
  await expect(endTurn).toHaveAttribute('aria-disabled', 'true');
  await endTurn.focus();
  await expect(endTurn.locator('..').getByRole('tooltip')).toBeVisible();
  await expect(endTurn).toHaveAccessibleDescription(/\w+/);
});

test('a damaged replay is refused with an explanation', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('import-file').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":1,"actions":[]}'),
  });
  await expect(page.getByRole('alert')).toContainText('options in this replay');
});
