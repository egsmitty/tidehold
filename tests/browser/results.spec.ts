import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { almostWon, finishedGame } from './finished.ts';
import { rollForFirst, watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, SAVE_KEY, savedMoves } from './saves.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const won = (page: Page) => page.getByRole('heading', { level: 1, name: /won$/ });
const question = (page: Page) =>
  page.getByRole('dialog', { name: 'Replace your unfinished game?' });
const saveText = (page: Page) => page.evaluate((key) => localStorage.getItem(key)!, SAVE_KEY);
const file = (text: string) => ({
  name: 'replay.json',
  mimeType: 'application/json',
  buffer: Buffer.from(text),
});
const openLastResult = async (page: Page) => {
  await openWith(page, finishedGame());
  await button(page, 'See the last result').click();
  await expect(won(page)).toBeVisible();
};

/** Makes the winning move by keyboard and mouse, and says how many points it takes. */
const winWith = async (
  page: Page,
  save: string,
  kind: 'settlement' | 'city',
  spot: number,
  speed: 'medium' | 'instant' = 'medium',
) => {
  await openWith(page, save, speed);
  await resume(page);
  await page.keyboard.press(kind === 'city' ? '3' : '2');
  await page.locator(`[data-target="${spot}"]`).click();
  await button(page, /^Confirm/).click();
  return { points: String(JSON.parse(save).config.targetPoints) };
};

test('a finished game offers its result, not a way to resume it', async ({ page }) => {
  await openWith(page, finishedGame());
  await expect(button(page, 'Resume')).toHaveCount(0);
  await expect(page.getByText(/won after \d+ turns/)).toBeVisible();
  await button(page, 'See the last result').click();
  await expect(won(page)).toBeVisible();
  await page.reload();
  await button(page, 'See the last result').click();
  await expect(won(page)).toBeVisible();

  // It is over, so nothing is asked before the next one.
  await button(page, /^Home/).click();
  await button(page, 'Start game').click();
  await expect(page.locator('.roll-off')).toBeVisible();
});

test('the result can be exported, and the board looked at', async ({ page }) => {
  await openLastResult(page);
  const download = page.waitForEvent('download');
  await button(page, /^Export replay/).click();
  const replay = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  expect(replay.actions).toEqual(JSON.parse(finishedGame()).actions);
  await expect(page.getByText(/^Saved .+\.json/)).toBeVisible();

  await button(page, /^View the board/).click();
  await expect(page.locator('.game')).toBeVisible();
  await expect(won(page)).toHaveCount(0);
  await button(page, 'Back to the results').click();
  await expect(won(page)).toBeVisible();
});

test('Same board and Rematch keep the opponents, without a question', async ({ page }) => {
  await openWith(page, finishedGame('randomAll'));
  for (const [name, sameSeed] of [
    [/^Same board/, true],
    [/^Rematch/, false],
  ] as const) {
    await button(page, 'See the last result').click();
    const before = JSON.parse(await saveText(page));
    expect(before.personalities).toHaveLength(3);
    await button(page, name).click();
    await expect(page.locator('.roll-off')).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    const after = JSON.parse(await saveText(page));
    expect(after.actions).toEqual([]);
    expect(after.seed === before.seed).toBe(sameSeed);
    expect(after.config).toEqual(before.config);
    expect(after.opponents).toEqual(before.opponents);
    expect(after.personalities).toEqual(before.personalities);
    await page.evaluate(
      ([key, text]) => localStorage.setItem(key!, text!),
      [SAVE_KEY, JSON.stringify(before)],
    );
    await page.reload();
  }
});

test('starting a new game asks before it replaces an unfinished one', async ({ page }) => {
  await openWith(page, savedPositions().roll);
  await page.getByRole('radio', { name: /^Random tiles$/ }).check();
  const save = await saveText(page);
  const seed = page.getByRole('textbox', { name: 'Seed' });
  await seed.press('Enter');
  await expect(question(page)).toContainText(/Turn \d+, you have \d+ points?\./);
  // A second Enter lands on the harmless answer.
  await page.keyboard.press('Enter');
  await expect(question(page)).toHaveCount(0);
  await expect(seed).toBeFocused();
  expect(await saveText(page)).toBe(save);

  await button(page, 'Start game').click();
  await page.keyboard.press('Escape');
  await expect(question(page)).toHaveCount(0);
  await button(page, 'Start game').click();
  await button(page, 'Replace it').click();
  await rollForFirst(page);
  expect(JSON.parse(await saveText(page)).actions.length).toBeLessThan(
    JSON.parse(save).actions.length,
  );
});

test('a new game starts at once when there is nothing to lose', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Start game').click();
  await expect(page.locator('.roll-off')).toBeVisible();
});

test('an imported replay asks first, is saved at once and survives a reload', async ({ page }) => {
  const other = JSON.parse(savedPositions().roll).actions.length;
  await openWith(page, savedPositions().richTurn);
  const mine = await savedMoves(page);
  expect(other).not.toBe(mine);

  await page.getByTestId('import-file').setInputFiles(file(savedPositions().roll));
  await button(page, 'Keep my game').click();
  expect(await savedMoves(page)).toBe(mine);

  // The same from the menu of the game itself.
  await resume(page);
  await button(page, 'Menu').click();
  await page.getByTestId('menu-import').setInputFiles(file(savedPositions().roll));
  await expect(question(page)).toBeVisible();
  await button(page, 'Replace it').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await savedMoves(page)).toBe(other);
  await page.reload();
  await resume(page);
  await expect(page.locator('.game')).toBeVisible();
  expect(await savedMoves(page)).toBe(other);
});

test('dragging out of a dialog leaves it open, and a click beside it closes it', async ({
  page,
}) => {
  await page.goto('/');
  await button(page, 'Settings').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const heading = (await dialog.getByRole('heading', { name: 'Settings' }).boundingBox())!;
  await page.mouse.move(heading.x + 5, heading.y + 5);
  await page.mouse.down();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toHaveCount(0);
});

test('a screen that cannot be drawn says so, and the save survives', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWith(page, savedPositions().richTurn);
  const save = JSON.parse(await saveText(page));
  await page.evaluate(() => {
    Array.prototype.findLastIndex = () => {
      throw new Error('Broken on purpose');
    };
  });
  await resume(page);
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await button(page, 'Copy bug report').click();
  await expect(page.getByText(/^Bug report copied/)).toBeVisible();
  const report = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(report.actions).toEqual(save.actions);
  expect(report.problems[0]).toContain('Broken on purpose');

  await button(page, 'Go to the start screen').click();
  await resume(page);
  await expect(page.locator('.game')).toBeVisible();
  expect(await savedMoves(page)).toBe(save.actions.length);
});

test('a bug report holds the whole game, also when the clipboard is blocked', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWith(page, savedPositions().richTurn);
  await resume(page);
  await button(page, 'Menu').click();
  await page.getByRole('tab', { name: 'This game' }).click();
  await button(page, /^Copy bug report/).click();
  await expect(page.locator('.menu-message')).toContainText('Bug report copied');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(copied).actions).toHaveLength(await savedMoves(page));

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('Blocked'));
  });
  await button(page, /^Copy bug report/).click();
  await expect(page.getByRole('textbox', { name: 'Bug report' })).toHaveValue(copied);
});

test('study mode explains a computer move in words, behind a spoiler label', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().richTurn, 'instant');
  await button(page, 'Settings').click();
  await page.getByRole('checkbox', { name: /Study mode/ }).check();
  await button(page, 'Close').click();
  await resume(page);
  const study = page.getByRole('region', { name: /Study mode/ });
  await expect(study.getByText('Spoiler')).toBeVisible();
  await expect(study).toContainText('will appear here');
  await page.locator('.tray button', { hasText: 'End turn' }).click();
  const move = study.locator('summary').first();
  await expect(move).toBeVisible({ timeout: 30_000 });
  await move.press('Enter');
  await expect(study.locator('details[open]').first()).toContainText(/Plus helps, minus hurts/);
  // Words for a player, not the labels that the computer players use among themselves.
  expect(await study.innerText()).not.toMatch(/\w+:\w|\w+-\w+-\w+|undefined|NaN/);
  expect(errors).toEqual([]);
});

test('the menu says when another tab has taken over the save', async ({ page, context }) => {
  await openWith(page, savedPositions().richTurn);
  await resume(page);
  await button(page, 'Menu').click();
  await expect(button(page, 'Save For Later')).toBeVisible();
  await button(page, 'Back to the game').click();

  const other = await context.newPage();
  await other.goto('/');
  await resume(other);
  await page.locator('.tray button', { hasText: 'End turn' }).click();
  await expect(page.getByRole('alert')).toContainText('no longer saved');
  await button(page, 'Menu').click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toContainText(
    'A game was opened in another tab, so this one is no longer saved.',
  );
  await expect(button(page, 'Save For Later')).toHaveCount(0);
  // Quitting here leaves the other tab's game alone.
  await button(page, 'QUIT').click();
  await page
    .getByRole('dialog', { name: 'Quit this game?' })
    .getByText('Quit', { exact: true })
    .click();
  await expect(button(page, 'Resume')).toBeVisible();
});

for (const [motion, speed] of [
  ['no-preference', 'medium'],
  ['no-preference', 'instant'],
  ['reduce', 'medium'],
] as const)
  test(`winning gets a show, then the results (motion: ${motion}, ${speed})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const { save, kind, spot } = almostWon();
    const { points } = await winWith(page, save, kind, spot, speed);
    const show = page.locator('.win-plank');
    await expect(show).toContainText('Victory!');
    const since = Date.now();
    await expect(won(page)).toHaveCount(0);
    await expect(show.locator('.win-plank-score b')).toHaveText(points);
    await expect(page.locator('.win-fireworks')).toHaveCount(motion === 'reduce' ? 0 : 1);
    await expect(won(page)).toBeFocused({ timeout: 12_000 });
    // Long enough to enjoy it.
    expect(Date.now() - since).toBeGreaterThan(motion === 'reduce' ? 3000 : 7500);
    await expect(show).toHaveCount(0);
  });

test('a key skips the show, but not in its first second', async ({ page }) => {
  const { save, kind, spot } = almostWon();
  await winWith(page, save, kind, spot);
  const show = page.locator('.win-plank');
  await expect(show).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(show).toBeVisible();
  await page.waitForTimeout(1100);
  await page.keyboard.press('Enter');
  await expect(won(page)).toBeFocused({ timeout: 500 });
  await page.reload();
  await button(page, 'See the last result').click();
  await expect(won(page)).toBeVisible();
  await expect(page.locator('.win-plank')).toHaveCount(0);
});

test('a lost game has no confetti', async ({ page }) => {
  await openWith(
    page,
    finishedGame('classic', (winner) => winner !== 0),
  );
  await button(page, 'See the last result').click();
  await expect(page.locator('.victory-head')).toContainText('You came');
  await expect(page.locator('.confetti')).toHaveCount(0);
});
