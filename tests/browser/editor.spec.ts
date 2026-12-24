import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { HARBOR_EDGES } from '../../src/engine/index.ts';
import type { Board } from '../../src/engine/types.ts';
import { fixRandomness, playUntil, rollForFirst, watchForErrors } from './player.ts';
import { savedMoves } from './saves.ts';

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
  await rollForFirst(page);
  await expect(page.locator('.game')).toBeVisible();
  expect(errors).toEqual([]);
});

const importBoard = (page: Page, text: string) =>
  page
    .getByTestId('import-board')
    .setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });

const boardWith = (hexes: Board['hexes'], harbors: Board['harbors'] = []) =>
  JSON.stringify({ kind: 'tidehold-board', version: 1, board: { hexes, harbors } });

test('undo, moving a harbor, and files that are not boards', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Create your own' }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  const message = page.locator('.editor-message');
  await expect(undo).toHaveAttribute('aria-disabled', 'true');

  // Painting a tile with what it already is changes nothing, so there is nothing to undo.
  await page.getByRole('button', { name: 'desert', exact: true }).click();
  await page.locator('[data-target="9"]').click();
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
  await page.locator('[data-target="0"]').click();
  await undo.click();
  await expect(undo).toHaveAttribute('aria-disabled', 'true');

  await page.getByRole('radio', { name: 'Harbors' }).check();
  await page.getByRole('button', { name: 'move', exact: true }).click();
  const spots = page.locator('[data-target]');
  const before = await spots.evaluateAll((all) => all.map((spot) => spot.ariaLabel));
  await spots.nth(0).press('Enter');
  await expect(message).toHaveText('Now click where this harbor goes.');
  await spots.nth(1).press('Enter');
  await expect(spots.nth(1)).not.toHaveAttribute('aria-label', before[1]!);
  await undo.click();
  expect(await spots.evaluateAll((all) => all.map((spot) => spot.ariaLabel))).toEqual(before);

  for (const [text, reason] of [
    ['not json', /not valid JSON/],
    ['{"version":1,"actions":[]}', /not a board/],
    ['{"kind":"tidehold-board","version":1}', /That is not a board/],
    [boardWith([]), /19 tiles/],
    [boardWith(Array(19).fill({ terrain: 'desert', number: null })), /Add some land/],
  ] as const) {
    await importBoard(page, text);
    await expect(message).toHaveText(reason);
  }
  await expect(undo).toHaveAttribute('aria-disabled', 'true');

  // Leaving asks only when something would be lost.
  const cancel = page.getByRole('button', { name: 'Cancel' });
  const lost = page.getByRole('dialog', { name: 'Leave without your changes?' });
  await page.getByRole('radio', { name: 'Land' }).check();
  await page.locator('[data-target="0"]').click();
  await cancel.click();
  await page.keyboard.press('Enter');
  await expect(lost).toHaveCount(0);
  await expect(undo).not.toHaveAttribute('aria-disabled');
  await cancel.click();
  await lost.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
});

const desert = { terrain: 'desert', number: null } as const;
const ODD_BOARDS = {
  'one forest among deserts': boardWith([
    { terrain: 'forest', number: 6 },
    ...Array(18).fill(desert),
  ]),
  'nothing but fields with a 6': boardWith([
    desert,
    ...Array(18).fill({ terrain: 'fields', number: 6 }),
  ]),
  'a harbor on every coast': boardWith(
    [desert, ...Array(18).fill({ terrain: 'hills', number: 8 })],
    HARBOR_EDGES.map((edge) => ({ edge, kind: 'any' as const })),
  ),
};

for (const [name, board] of Object.entries(ODD_BOARDS))
  test(`an odd board plays: ${name}`, async ({ page }) => {
    const errors = watchForErrors(page);
    await fixRandomness(page, 3);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Instant' }).check();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('radio', { name: 'Create your own' }).click();
    await importBoard(page, board);
    await expect(page.locator('.editor-message')).toHaveText('Board imported.');
    await expect(page.getByText(/can only come from the supply/)).toBeVisible();
    await page.getByRole('button', { name: 'Use this board' }).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    await rollForFirst(page);
    await playUntil(page, async () => (await savedMoves(page)) > 60);
    expect(errors).toEqual([]);
  });
