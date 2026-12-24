import { expect, test } from '@playwright/test';
import { savedPositions } from './positions.ts';
import { openWith, resume } from './saves.ts';

test('the points board adds up, puts the leader on top and shows everyone', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'instant');
  await resume(page);
  const rows = page.locator('.standings li');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('Leads');
  const totals: number[] = [];
  for (const row of await rows.all()) {
    await expect(row).toBeInViewport({ ratio: 1 });
    const total = Number(await row.locator('.standings-points b').innerText());
    const worth = await row
      .locator('.track-piece')
      .evaluateAll((all) =>
        all.reduce(
          (sum, piece) => sum + Number(/(\d) points?$/.exec(piece.getAttribute('title')!)![1]),
          0,
        ),
      );
    expect(worth).toBe(total);
    totals.push(total);
  }
  expect(totals).toEqual(totals.toSorted((a, b) => b - a));
});

test('the log is one press away, and the choice is remembered', async ({ page }) => {
  await openWith(page, savedPositions().roll, 'instant');
  await resume(page);
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  await expect(page.locator('.standings')).toHaveCount(0);
  await expect(page.locator('.log-turn').last()).toBeInViewport();
  await page.reload();
  await resume(page);
  await expect(page.locator('.log-turn').last()).toBeInViewport();
  await page.getByRole('button', { name: 'Points', exact: true }).click();
  await expect(page.locator('.standings')).toBeVisible();
});

test('no scroll bar appears beside the board while cards fly and points flash', async ({
  page,
}) => {
  await openWith(page, savedPositions().richTurn, 'medium', { guide: 'coach' });
  await resume(page);
  // The widest thing that ever happens there: the flash of a new point.
  const spill = await page.evaluate(() => {
    for (const count of document.querySelectorAll('.count')) {
      count.classList.add('is-new', 'count-flash');
      for (const move of count.getAnimations({ subtree: true })) {
        move.pause();
        move.currentTime = 600;
      }
    }
    return ['.players', '.side'].map((name) => {
      const column = document.querySelector<HTMLElement>(name)!;
      return column.offsetHeight - column.clientHeight + column.offsetWidth - column.clientWidth;
    });
  });
  expect(spill).toEqual([0, 0]);
});
