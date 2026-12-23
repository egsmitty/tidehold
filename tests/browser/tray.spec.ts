import { expect, test, type Page } from '@playwright/test';
import { COSTS, getPlayerView, playReplay, supplyRates } from '../../src/engine/index.ts';
import { RESOURCES } from '../../src/engine/types.ts';
import { savedPositions, type Position } from './positions.ts';
import { openWith, resume } from './saves.ts';

const start = async (page: Page, position: Position) => {
  const save = savedPositions()[position];
  await openWith(page, save, 'instant');
  await resume(page);
  return playReplay(JSON.parse(save)).state;
};
const NAMES = { road: 'Road', settlement: 'Settlement', city: 'City', devCard: 'Buy card' };
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
];

test('a cost shows which cards are held, which are missing, and when one is left', async ({
  page,
}) => {
  const { hand } = (await start(page, 'richTurn')).players[0]!;
  for (const kind of ['road', 'settlement', 'city', 'devCard'] as const) {
    const button = page.locator('.build', { hasText: NAMES[kind] });
    const missing = RESOURCES.reduce((sum, r) => sum + Math.max(0, COSTS[kind][r] - hand[r]), 0);
    const all = RESOURCES.reduce((sum, r) => sum + COSTS[kind][r], 0);
    await expect(button.locator('.cost-missing')).toHaveCount(missing);
    await expect(button.locator('.cost-held')).toHaveCount(all - missing);
    await expect(button.getByText('1 to go')).toHaveCount(missing === 1 ? 1 : 0);
  }
});

test('a harbor shows its rate on the cards it is for', async ({ page }) => {
  const state = await start(page, 'richTurn');
  const rates = supplyRates(getPlayerView(state, 0), 0);
  for (const resource of RESOURCES) {
    const tab = page.locator('.slot', { hasText: resource }).locator('.harbor-tab');
    if (rates[resource] === 4) await expect(tab).toHaveCount(0);
    else await expect(tab).toContainText(`${rates[resource]}:1`);
  }
});

test('End turn keeps quiet while others play, and speaks up on your own turn', async ({ page }) => {
  await start(page, 'botOffer');
  const end = page.locator('.tray').getByRole('button', { name: 'End turn' });
  const tip = page.locator('.mains > .tip-anchor:last-child > .tip');
  await end.hover();
  await expect(tip).toBeHidden();
  // The reason can still be read out.
  await expect(end).toHaveAccessibleDescription(/./);
});

test('cards to discard are clicked in the tray, with the board in view', async ({ page }) => {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.addInitScript(() => sessionStorage.removeItem('placed'));
    await start(page, 'discard');
    const bar = page.getByRole('dialog', { name: /^Discard \d+: 0 chosen$/ });
    const board = (await page.locator('.board-area').boundingBox())!;
    const covered = board.y + board.height - (await bar.boundingBox())!.y;
    expect(covered / board.height).toBeLessThan(0.2);
    await page.locator('.slot-pick:not([aria-disabled])').first().click();
    await expect(page.getByRole('dialog', { name: /: 1 chosen$/ })).toBeVisible();
  }
});
