import { expect, test } from '@playwright/test';
import { watchForErrors } from './player.ts';
import { savedPositions, type Position } from './positions.ts';
import { openWith, resume, savedMoves } from './saves.ts';

const coached: Position[] = [
  'roll',
  'richTurn',
  'botOffer',
  'discard',
  'robber',
  'stealing',
  'market',
];

test('the coach is turned on in the settings, explains itself and can play its move', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().richTurn, 'instant');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Coach' }).check({ force: true });
  await page.getByRole('button', { name: 'Close' }).click();
  await resume(page);
  const before = await savedMoves(page);
  const coach = page.getByRole('region', { name: 'Coach' });
  await expect(coach.getByRole('button', { name: 'Do this' })).toBeVisible({ timeout: 15_000 });
  expect(await coach.locator('.guide-why li').count()).toBeGreaterThan(0);
  // Advice is free: nothing is played until the player says so.
  expect(await savedMoves(page)).toBe(before);
  await coach.getByRole('button', { name: 'Do this' }).click();
  await expect.poll(() => savedMoves(page)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

for (const position of coached)
  test(`the coach has advice that can be followed: ${position}`, async ({ page }) => {
    const errors = watchForErrors(page);
    await openWith(page, savedPositions()[position], 'instant', { guide: 'coach' });
    await resume(page);
    const before = await savedMoves(page);
    const play = page.getByRole('button', { name: 'Do this' });
    await expect(play).toBeVisible({ timeout: 15_000 });
    if (position === 'robber') await expect(page.locator('.coach-mark')).toBeVisible();
    // Without force: whatever window is open, the coach must stay within reach.
    await play.click();
    await expect.poll(() => savedMoves(page)).toBeGreaterThan(before);
    expect(errors).toEqual([]);
  });

test('the coach can be switched off and on at the table', async ({ page }) => {
  await openWith(page, savedPositions().roll, 'instant', { guide: 'coach' });
  await resume(page);
  const coach = page.getByRole('region', { name: 'Coach' });
  await coach.getByRole('button', { name: 'Turn off' }).click();
  await expect(coach).toHaveCount(0);
  await expect(page.locator('.coach-mark')).toHaveCount(0);
  await page.getByRole('button', { name: 'Coach' }).click();
  await expect(coach).toBeVisible();
  await page.keyboard.press('s');
  await expect(coach).toHaveCount(0);
});

test('the tutorial starts a first game, and the others wait while a lesson is open', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('tidehold.settings', '{"speed":"instant"}'));
  await page.reload();
  await page.getByRole('button', { name: 'Learn to play' }).click();
  const guide = page.getByRole('region', { name: 'Tutorial' });
  await expect(guide).toBeVisible();
  await page.getByRole('dialog').getByRole('button').last().click();
  const start = page.getByRole('dialog');
  await expect(async () => {
    if (await start.count()) await start.getByRole('button').last().click({ timeout: 500 });
    await expect(start).toHaveCount(0, { timeout: 200 });
  }).toPass({ timeout: 20_000 });

  await expect(guide).toContainText('Welcome to the island');
  const waiting = await savedMoves(page);
  await page.waitForTimeout(600);
  expect(await savedMoves(page)).toBe(waiting);

  for (const title of ['Every tile makes something', 'The numbers decide who earns']) {
    await guide.getByRole('button', { name: 'Got it' }).click();
    await expect(guide).toContainText(title);
  }
  await guide.getByRole('button', { name: 'Got it' }).click();
  await expect(guide).toContainText('Place your first settlement', { timeout: 15_000 });
  // Doing it teaches it: the lesson makes way for the next one.
  await page.locator('[data-target]').first().click();
  await page.keyboard.press('Enter');
  await expect(guide).toContainText('Now a road');

  // The bubble lies beside what it points at, and the reason comes only when asked for.
  await expect(guide.locator('.tutor')).toHaveAttribute('data-side', 'right');
  await expect(guide.locator('.tutor-why')).toHaveCount(0);
  await guide.getByRole('button', { name: 'Why?' }).click();
  await expect(guide.locator('.tutor-why')).toBeVisible();

  // What has been read stays read.
  await page.reload();
  await resume(page);
  await expect(guide).toContainText('Now a road');
  await guide.getByRole('button', { name: 'Turn off' }).click();
  await expect(guide).toHaveCount(0);
  expect(errors).toEqual([]);
});
