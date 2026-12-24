import { expect, test, type Page } from '@playwright/test';
import { changeSpeed } from './player.ts';
import { savedPositions, type Position } from './positions.ts';
import { openWith, resume, SAVE_KEY, savedMoves } from './saves.ts';

/** Small things that go wrong under quick hands, on a keyboard, or while nobody is looking. */

const load = async (page: Page, position: Position, speed = 'fast') => {
  await openWith(page, savedPositions()[position], speed);
  await resume(page);
};
const tray = (page: Page, name: string) =>
  page.locator('.tray').getByRole('button', { name: new RegExp(`^${name}`) });
const spot = (page: Page) => page.locator('[data-target]:focus');
const confirmButton = (page: Page) => page.getByRole('button', { name: /^Confirm/ });
const lastMove = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).actions.at(-1).type as string,
    SAVE_KEY,
  );

test('turning on the coach keeps the cards already chosen for a discard', async ({ page }) => {
  await openWith(page, savedPositions().discard, 'fast');
  await resume(page);
  const panel = page.getByRole('dialog', { name: /^Discard/ });
  await page.locator('.slot-pick:not([aria-disabled])').first().click();
  await expect(panel).toContainText('1 chosen');
  await page.keyboard.press('s');
  await expect(page.getByRole('region', { name: 'Coach' })).toContainText('Do this', {
    timeout: 20_000,
  });
  await expect(panel).toContainText('1 chosen');
});

test('the keyboard focus follows from one tool to the next and back', async ({ page }) => {
  await load(page, 'builder');
  await page.keyboard.press('1');
  await expect(spot(page)).toHaveCount(1);
  await page.keyboard.press('2');
  await expect(spot(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(tray(page, 'Settlement')).toBeFocused();
  await page.keyboard.press('1');
  await expect(spot(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect.poll(() => lastMove(page)).toBe('buildRoad');
  await expect(tray(page, 'Road')).toBeFocused();
});

test('after Roll the focus is in the tray, and not on End turn', async ({ page }) => {
  await load(page, 'roll');
  await tray(page, 'Roll dice').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.throws')).toBeVisible();
  await expect(page.locator('.hand')).toBeFocused({ timeout: 1000 });
});

test('holding Enter chooses a spot without confirming it', async ({ page }) => {
  await load(page, 'builder');
  await page.keyboard.press('1');
  await expect(spot(page)).toHaveCount(1);
  const moves = await savedMoves(page);
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(confirmButton(page)).toBeVisible();
  expect(await savedMoves(page)).toBe(moves);
});

for (const speed of ['instant', 'medium'])
  test(`a double click on Buy card buys one card at ${speed} speed`, async ({ page }) => {
    await load(page, 'buyPoint', speed);
    const moves = await savedMoves(page);
    await tray(page, 'Buy card').dblclick();
    await expect(page.locator('.card-view')).toContainText('Victory Point');
    expect(await savedMoves(page)).toBe(moves + 1);
  });

test('a drawn point is not counted before the card has been seen', async ({ page }) => {
  await load(page, 'buyPoint', 'slow');
  const points = page.locator('.player-panel.is-you .points b');
  const before = await points.textContent();
  await page.keyboard.press('4');
  await expect(page.locator('.flying-devCard')).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(await points.textContent()).toBe(before);
  await expect(points).not.toHaveText(before!, { timeout: 6000 });
});

test('with one road piece left, the sign and the prompt agree', async ({ page }) => {
  await load(page, 'lastRoad');
  await page.keyboard.press('b');
  await expect(page.locator('.road-sign')).toContainText('Free road 1 of 1');
  await expect(page.locator('.prompt')).toContainText('Free road 1 of 1');
});

test('the build buttons rest while free roads are being placed', async ({ page }) => {
  await load(page, 'roadCard');
  await page.keyboard.press('b');
  await page.locator('[data-target]').first().click();
  const road = tray(page, 'Road');
  await expect(road).toHaveAttribute('aria-disabled', 'true');
  await road.click({ force: true });
  await expect(page.locator('.target-selected')).toHaveCount(1);
});

test('slowing down in the middle of a throw leaves the throw as it was', async ({ page }) => {
  await load(page, 'roll');
  const length = () =>
    page.locator('.throws').evaluate((dice) => getComputedStyle(dice).getPropertyValue('--tumble'));
  await page.keyboard.press('r');
  const before = await length();
  await changeSpeed(page, 'Slow');
  expect(await length()).toBe(before);
});

test('the answers to an offer can be skipped with a button', async ({ page }) => {
  await load(page, 'myOffer', 'slow');
  const skip = page.getByRole('button', { name: /^Skip/ });
  await expect(skip.first()).toBeVisible();
  await skip.last().click({ timeout: 2000 });
});

test('the computer players wait while the rules are open', async ({ page }) => {
  await load(page, 'botOffer', 'fast');
  await page.getByRole('button', { name: /^Decline/ }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('tab', { name: 'Rules' }).click();
  await page.waitForTimeout(800);
  const moves = await savedMoves(page);
  await page.waitForTimeout(3000);
  expect(await savedMoves(page)).toBe(moves);
  await page.keyboard.press('Escape');
  await expect.poll(() => savedMoves(page), { timeout: 10_000 }).toBeGreaterThan(moves);
});

test('nothing piles up in the air while the tab is hidden', async ({ page }) => {
  await load(page, 'botOffer', 'fast');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    // Browsers stop the clock of animations in a hidden tab. A test page is never really hidden.
    const { animate } = Element.prototype;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      animation.pause();
      return animation;
    };
  });
  const moves = await savedMoves(page);
  await page.getByRole('button', { name: /^Decline/ }).click();
  await expect.poll(() => savedMoves(page), { timeout: 20_000 }).toBeGreaterThan(moves + 5);
  await expect(page.locator('.flying')).toHaveCount(0, { timeout: 1000 });
});
