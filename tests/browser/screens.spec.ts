import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { finishedGame } from './finished.ts';
import { watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, savedMoves } from './saves.ts';

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
];

const jsonFile = (text: string) => ({
  name: 'file.json',
  mimeType: 'application/json',
  buffer: Buffer.from(text),
});

/** What is wrong with the sizes in one part of the page: too small to touch, or cut off. */
const sizeProblems = (page: Page, part: string) =>
  page.locator(part).evaluate((root) => {
    const problems: string[] = [];
    if (root.scrollWidth > root.clientWidth + 1) problems.push('scrolls sideways');
    for (const control of root.querySelectorAll('button, summary, label:has(input)')) {
      const { width, height } = control.getBoundingClientRect();
      if (width > 0 && (width < 43.5 || height < 43.5))
        problems.push(`${control.textContent}: ${width} x ${height}`);
    }
    return problems;
  });

test('discarding with the keyboard counts down, and a chosen card can be taken back', async ({
  page,
}) => {
  await openWith(page, savedPositions().discard);
  await resume(page);
  const panel = page.getByRole('dialog', { name: /^Discard/ });
  const discard = panel.getByRole('button', { name: 'Discard', exact: true });
  const owed = Number(/\d+/.exec(await panel.getByRole('heading').innerText())![0]);
  const more = panel.locator('button[aria-label^="More"]:not([aria-disabled])');

  await expect(discard).toHaveAttribute('aria-disabled', 'true');
  for (let chosen = 0; chosen < owed; chosen++) {
    await expect(panel.getByText(`${chosen} of ${owed}`)).toBeVisible();
    await more.first().press('Enter');
  }
  await expect(panel.getByText('Ready')).toBeVisible();
  await expect(more).toHaveCount(0);

  await panel.locator('.places button').first().press('Enter');
  await expect(discard).toHaveAttribute('aria-disabled', 'true');
  await more.first().press('Enter');
  const before = await savedMoves(page);
  await discard.press('Enter');
  await expect(panel).toHaveCount(0);
  await expect.poll(() => savedMoves(page)).toBeGreaterThan(before);
});

for (const size of SIZES)
  test(`choices fit over the board at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const position of ['discard', 'stealing'] as const) {
      await page.addInitScript(() => sessionStorage.removeItem('placed'));
      await openWith(page, savedPositions()[position]);
      await resume(page);
      await expect(page.locator('.game > .panel')).toBeVisible();
      expect(await sizeProblems(page, '.game > .panel')).toEqual([]);
      const cutOff = await page
        .locator('.game > .panel')
        .evaluate((panel) => panel.scrollHeight - panel.clientHeight);
      expect(cutOff).toBeLessThanOrEqual(1);
    }
  });

test('the winner is announced, and a stray Enter does not start a rematch', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, finishedGame());
  await page.getByRole('button', { name: 'See the last result' }).click();
  const heading = page.getByRole('heading', { level: 1, name: /won$/ });
  await expect(heading).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading).toBeVisible();

  // The parts in each row add up to its total, unless some of them are hidden.
  for (const row of await page.getByRole('table', { name: 'Points' }).locator('tbody tr').all()) {
    const cells = (await row.locator('td').allInnerTexts()).slice(-6);
    if (cells.includes('hidden')) continue;
    const numbers = cells.map(Number);
    const total = numbers.pop();
    expect(numbers.reduce((sum, points) => sum + points, 0)).toBe(total);
  }
  await page.getByRole('button', { name: /^Rematch/ }).click();
  await expect(page.locator('.roll-off')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a card played earlier can be read from the log, by keyboard', async ({ page }) => {
  await openWith(page, savedPositions().roll);
  await resume(page);
  const played = page
    .locator('#log')
    .getByRole('button', { name: /^\w+ played / })
    .last();
  await played.press('Enter');
  const card = page.locator('.card-view');
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(played).toBeFocused();
});

test('a replay can be exported, and imported again from the menu', async ({ page }) => {
  await openWith(page, savedPositions().richTurn);
  await resume(page);
  const moves = await savedMoves(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export replay/ }).click();
  const replay = readFileSync(await (await download).path(), 'utf8');
  expect(JSON.parse(replay).actions).toHaveLength(moves);

  await page.getByTestId('menu-import').setInputFiles(jsonFile('{"version":1}'));
  await expect(page.locator('.menu-message')).toHaveText(/not a saved game/);
  await page.getByTestId('menu-import').setInputFiles(jsonFile(replay));
  await page.getByRole('button', { name: 'Replace it' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
  await expect(page.locator('.game')).toBeVisible();
});

test('the rules can be reached by topic, and closing them gives the focus back', async ({
  page,
}) => {
  await page.goto('/');
  const open = page.getByRole('button', { name: 'How to play' });
  await open.press('Enter');
  const rules = page.getByRole('dialog', { name: 'How to play' });
  for (const [topic, title] of [
    ['House rules', 'House rules'],
    ['The goal', 'Be first to 10 points'],
    ['Trading', 'Trading'],
  ] as const) {
    await rules.getByRole('button', { name: topic }).press('Enter');
    const heading = rules.getByRole('heading', { name: title });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
  }
  await page.keyboard.press('Escape');
  await expect(rules).toHaveCount(0);
  await expect(open).toBeFocused();
});

for (const size of SIZES)
  test(`settings, rules and new game fit at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    expect(await sizeProblems(page, '.setup')).toEqual([]);
    for (const sheet of ['Settings', 'How to play']) {
      await page.getByRole('button', { name: sheet }).click();
      expect(await sizeProblems(page, 'dialog')).toEqual([]);
      await page.getByRole('button', { name: 'Close' }).click();
    }
  });
