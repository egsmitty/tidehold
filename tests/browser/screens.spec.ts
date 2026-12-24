import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { finishedGame } from './finished.ts';
import { playUntil, watchForErrors } from './player.ts';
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
  const more = page.locator('.slot-pick:not([aria-disabled])');

  await expect(discard).toHaveAttribute('aria-disabled', 'true');
  for (let chosen = 0; chosen < owed; chosen++) {
    await expect(panel.getByRole('heading')).toHaveText(`Discard ${owed}: ${chosen} chosen`);
    await more.first().press('Enter');
  }
  await expect(more).toHaveCount(0);

  await panel
    .getByRole('button', { name: /^Keep 1/ })
    .first()
    .press('Enter');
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
      const choice = position === 'discard' ? '.discard-bar' : '.game > .panel';
      await expect(page.locator(choice)).toBeVisible();
      expect(await sizeProblems(page, choice)).toEqual([]);
      const cutOff = await page
        .locator(choice)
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
  await page.keyboard.press('l');
  await expect(page.locator('#log')).toBeFocused();
  const played = page
    .locator('#log')
    .getByRole('button', { name: /^Played / })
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
  await page.getByRole('tab', { name: 'This game' }).click();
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

for (const { width, height } of SIZES)
  for (const place of ['first screen', 'menu'])
    test(`every topic of the rules comes to the top, and nothing else moves: ${place} at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      if (place === 'menu') {
        await openWith(page, savedPositions().richTurn, 'instant');
        await resume(page);
        await page.locator('.menu-button').click();
        await page.getByRole('tab', { name: 'Rules' }).click();
      } else {
        await page.goto('/');
        await page.getByRole('button', { name: 'How to play' }).click();
      }
      const topics = page.locator('.lesson-nav button');
      const bar = async () => (await page.locator('.lesson-nav').boundingBox())!;
      await expect(topics).toHaveCount(8);
      const steps = [0, 1, 2, 3, 4, 5, 6, 7, 6, 0, 7, 3];
      for (const topic of steps) {
        await topics.nth(topic).click();
        await expect(page.locator('dialog .modal-head')).toBeInViewport({ ratio: 1 });
        // Less than a pixel may be lost to rounding.
        await expect(page.locator('.lesson-nav')).toBeInViewport({ ratio: 0.98 });
        const { y, height: tall } = await bar();
        const heading = (await page.locator('.lesson h3').nth(topic).boundingBox())!;
        // Just below the topics: not under them, and not far down the page.
        expect(heading.y - (y + tall), `topic ${topic}`).toBeGreaterThanOrEqual(0);
        expect(heading.y - (y + tall), `topic ${topic}`).toBeLessThan(110);
      }
    });

test('the menu holds everything, by mouse and by keyboard', async ({ page }) => {
  await openWith(page, savedPositions().richTurn);
  await resume(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  const chosen = menu.getByRole('tab', { selected: true });
  await expect(chosen).toHaveText('Settings');
  await expect(chosen).toBeFocused();
  // It grows a little as it opens.
  await menu.evaluate((window) => Promise.all(window.getAnimations().map((a) => a.finished)));
  const size = await menu.boundingBox();
  for (const [name, sign] of [
    ['Rules', 'Your turn'],
    ['Shortcuts', 'Roll the dice'],
    ['This game', 'Points to win'],
  ] as const) {
    await page.keyboard.press('ArrowDown');
    await expect(chosen).toHaveText(name);
    await expect(chosen).toBeFocused();
    await expect(menu.getByRole('tabpanel')).toContainText(sign);
    // The tabs must not move under the pointer.
    expect(await menu.boundingBox()).toEqual(size);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused();
  await page.keyboard.press('?');
  await expect(chosen).toHaveText('Shortcuts');
  await menu.getByRole('button', { name: 'Save For Later' }).click();
  await expect(page.getByRole('heading', { name: 'Play solo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
});

test('QUIT asks first, and then the game is gone', async ({ page }) => {
  await openWith(page, savedPositions().richTurn);
  await resume(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'QUIT' }).click();
  const question = page.getByRole('dialog', { name: 'Quit this game?' });
  const keep = question.getByRole('button', { name: 'Keep playing' });
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: 'QUIT' }).click();
  await question.getByRole('button', { name: 'Quit' }).click();
  await expect(page.getByRole('heading', { name: 'Play solo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Play solo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
});

test('Esc closes what is open, then opens the menu and pauses the game', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'fast');
  await resume(page);
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await page.keyboard.press('t');
  await expect(page.locator('.trade-window')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.trade-window')).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await page.locator('.tray button', { hasText: 'End turn' }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toContainText('Game paused');
  // A move already under way may land. After that the computer players stay still.
  await page.waitForTimeout(500);
  const moves = await savedMoves(page);
  await page.waitForTimeout(3500);
  expect(await savedMoves(page)).toBe(moves);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect.poll(() => savedMoves(page), { timeout: 10_000 }).toBeGreaterThan(moves);
});

for (const { width, height } of SIZES)
  test(`the players fit, and the keyboard reads them out in full, at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openWith(page, savedPositions().roll);
    await resume(page);
    const column = page.locator('.players');
    const spare = await column.evaluate((e) => [
      e.scrollHeight - e.clientHeight,
      e.scrollWidth - e.clientWidth,
    ]);
    expect(Math.max(...spare)).toBeLessThanOrEqual(0);
    const cutOff = await column.locator('.player-panel').evaluateAll(
      (panels) =>
        panels.filter((panel) => {
          const edge = panel.getBoundingClientRect().right;
          return [...panel.querySelectorAll('li')].some(
            (item) => item.lastElementChild!.getBoundingClientRect().right > edge,
          );
        }).length,
    );
    expect(cutOff).toBe(0);
    // The hidden words in the log must not make the page itself scroll.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      ),
    ).toBe(0);
    await page.keyboard.press('Tab');
    const holdings = column.locator('.holdings').first();
    await holdings.focus();
    await expect(holdings.getByRole('tooltip')).toBeVisible();
    await expect(holdings).toHaveAccessibleDescription(/resource cards?.*development card.*Knight/);
  });

test('a strip tells what happened since your last turn, then goes away', async ({ page }) => {
  await openWith(page, savedPositions().roll, 'fast');
  await resume(page);
  const news = page.locator('.away-news p');
  await playUntil(page, () => news.isVisible());
  await expect(news).toHaveCount(0, { timeout: 5000 });
});
