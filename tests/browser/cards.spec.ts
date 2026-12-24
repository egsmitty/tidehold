import { expect, test, type Page } from '@playwright/test';
import { watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, SAVE_KEY } from './saves.ts';

const load = async (page: Page, position: keyof ReturnType<typeof savedPositions>) => {
  await openWith(page, savedPositions()[position], 'fast');
  await resume(page);
};
const lastMoves = (page: Page, count: number) =>
  page.evaluate(
    ([key, n]) =>
      JSON.parse(localStorage.getItem(key as string)!)
        .actions.slice(-(n as number))
        .map((action: { type: string }) => action.type) as string[],
    [SAVE_KEY, count] as const,
  );
const spots = (page: Page) => page.locator('[data-target]');
const spotIds = (page: Page) =>
  spots(page).evaluateAll((all) => all.map((spot) => spot.getAttribute('data-target')!));
const view = (page: Page) => page.locator('.card-view');
const inHand = (page: Page, name: string) =>
  page.locator('.dev-card').and(page.getByRole('button', { name: new RegExp(`^${name}`) }));

test('Road Builder builds two roads, chosen together', async ({ page }) => {
  const errors = watchForErrors(page);
  await load(page, 'roadCard');
  await inHand(page, 'Road Builder').click();
  await expect(view(page)).toContainText('Road Builder');
  await view(page).getByRole('button', { name: 'Play Road Builder' }).click();

  const sign = page.locator('.road-sign');
  await expect(sign).toContainText('Free road 1 of 2');
  const before = await spotIds(page);
  await spots(page).first().click();
  await expect(sign).toContainText('Free road 2 of 2');
  // The first road stays chosen, and the spots it leads to can be chosen as well.
  const after = await spotIds(page);
  expect(after).toContain(before[0]);
  await expect(page.locator('.target-selected')).toHaveCount(1);
  const opened = after.find((id) => !before.includes(id)) ?? after.find((id) => id !== before[0])!;
  await page.locator(`[data-target="${opened}"]`).click();
  await expect(page.locator('.target-selected')).toHaveCount(2);
  await page.getByRole('button', { name: /^Confirm/ }).click();

  await expect(sign).toHaveCount(0);
  expect(await lastMoves(page, 3)).toEqual(['playRoadBuilder', 'buildRoad', 'buildRoad']);
  expect(errors).toEqual([]);
});

test('Road Builder also works one road at a time, with the keyboard', async ({ page }) => {
  await load(page, 'roadCard');
  await page.keyboard.press('b');
  const sign = page.locator('.road-sign');
  for (const road of [1, 2]) {
    await expect(sign).toContainText(`Free road ${road} of 2`);
    await expect(page.locator('[data-target]:focus')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('.target-selected')).toHaveCount(1);
    await page.keyboard.press('Enter');
  }
  await expect(sign).toHaveCount(0);
  expect(await lastMoves(page, 3)).toEqual(['playRoadBuilder', 'buildRoad', 'buildRoad']);
});

test('with one road piece left, Road Builder says why it builds only one', async ({ page }) => {
  await load(page, 'lastRoad');
  await page.keyboard.press('b');
  await expect(page.locator('.road-sign')).toContainText('Free road 1 of 1');
  await spots(page).first().click();
  await page.getByRole('button', { name: /^Confirm/ }).click();
  await expect(page.locator('.road-sign')).toContainText('only 1 road piece left');
  expect(await lastMoves(page, 2)).toEqual(['playRoadBuilder', 'buildRoad']);
});

for (const width of [1280, 768]) {
  test(`a bought card is held up to read at ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 720 });
    await load(page, 'buyCard');
    await page.keyboard.press('4');
    await expect(view(page)).toContainText('Knight');
    await expect(view(page)).toContainText('Move the robber');
    await expect(view(page)).toContainText('You can play this from your next turn.');
    await expect(view(page)).toBeInViewport({ ratio: 1 });
    const scrolls = await view(page).evaluate((card) => card.scrollHeight > card.clientHeight + 1);
    expect(scrolls).toBe(false);
    await page.keyboard.press('Escape');
    await expect(view(page)).toHaveCount(0);
  });
}

test('a card in hand opens with the keyboard and is not played by looking at it', async ({
  page,
}) => {
  await load(page, 'pointCard');
  const moves = await lastMoves(page, 5);
  const card = inHand(page, 'Victory Point');
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(view(page)).toContainText('It already counts');
  await expect(view(page).getByRole('button', { name: /^Play/ })).toHaveCount(0);
  await expect(view(page).getByRole('button', { name: /^Close/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(view(page)).toHaveCount(0);
  await expect(card).toBeFocused();
  expect(await lastMoves(page, 5)).toEqual(moves);
});

test('a card an opponent played can be read from the log and beside the board', async ({
  page,
}) => {
  await load(page, 'roll');
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  const played = page.locator('#log').getByRole('button', { name: /^Played / });
  if ((await played.count()) === 0) await page.getByRole('button', { name: /earlier/ }).click();
  await played.first().click();
  await expect(view(page)).toContainText('played this.');
  await expect(view(page).getByRole('button', { name: /^Play / })).toHaveCount(0);
});

test('closing a card gives the focus back without showing the tip again', async ({ page }) => {
  await load(page, 'pointCard');
  const card = inHand(page, 'Victory Point');
  await card.click();
  await view(page)
    .getByRole('button', { name: /^Close/ })
    .click();
  await expect(card).toBeFocused();
  await expect(page.locator('.tray .tip:visible')).toHaveCount(0);
  // Tab is a way of asking, so tips come back with it.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(card).toBeFocused();
  await expect(page.locator('.tray .tip:visible')).toHaveCount(1);
});
