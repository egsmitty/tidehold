import { expect, test, type Page } from '@playwright/test';
import { createGame } from '../../src/engine/index.ts';
import type { GameConfig, GameEvent } from '../../src/engine/types.ts';
import { watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, savedMoves } from './saves.ts';

const config: GameConfig = {
  playerCount: 4,
  boardType: 'classic',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
};
type RollOff = Extract<GameEvent, { type: 'rollOff' }>;

/** A new game, not yet begun, whose roll-off goes as wanted. */
const newGame = (wanted: (event: RollOff) => boolean) => {
  for (let entropy = 1; ; entropy++) {
    const event = createGame(config, 'cove', entropy).events[0] as RollOff;
    if (!wanted(event)) continue;
    const opponents = ['easy', 'easy', 'easy'];
    const save = { version: 1, config, seed: 'cove', entropy, actions: [], opponents };
    return { event, save: JSON.stringify(save) };
  }
};
const NAMES = ['You', 'Maren', 'Tobias', 'Ines'];
const dialog = (page: Page) => page.locator('.roll-off');
const seats = (page: Page) => dialog(page).locator('.rollers li');

test('rolling for first shows each throw in turn and gives nothing away early', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  const { event, save } = newGame((e) => e.startingPlayer === 2 && e.rolls.length === 1);
  await openWith(page, save, 'fast');
  await resume(page);

  const givesAway = () =>
    page.evaluate(() => {
      const text = document.body.textContent!;
      return [
        /(You go|Maren goes|Tobias goes|Ines goes) first/.test(text),
        /won the roll-off|Playing now|Your turn|Tobias plays|is choosing/.test(text),
        document.querySelector('.opponent.is-active, .tray.is-mine, .is-winner') !== null,
        document.querySelector('[data-target]') !== null,
      ];
    });
  const nothing = [false, false, false, false];
  expect(await givesAway()).toEqual(nothing);

  await page.getByRole('button', { name: 'Roll for first' }).click();
  for (const [player, pair] of event.rolls[0]!.entries()) {
    await expect(dialog(page).locator('.throws')).toBeVisible();
    expect(await givesAway()).toEqual(nothing);
    const total = pair![0] + pair![1];
    await expect(
      seats(page).nth(player).locator('.dice-pair:not([data-hidden=true]) b'),
    ).toHaveText(String(total));
  }
  await expect(dialog(page).getByRole('heading')).toHaveText('Tobias goes first');
  await page.getByRole('button', { name: 'Start placing' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.opponent.is-active')).toContainText('Tobias');
  expect(errors).toEqual([]);
});

test('a tie is rolled again, and the player throws their own dice', async ({ page }) => {
  const { event, save } = newGame((e) => e.rolls.length === 2 && e.rolls[1]![0] !== null);
  await openWith(page, save, 'instant');
  await resume(page);
  await page.getByRole('button', { name: 'Roll for first' }).click();
  await expect(dialog(page).getByRole('status')).toContainText(/tied on \d+\. Roll again\./);
  await page.getByRole('button', { name: 'Roll again' }).click();
  const winner = NAMES[event.startingPlayer]!;
  await expect(dialog(page).getByRole('heading')).toHaveText(
    winner === 'You' ? 'You go first' : `${winner} goes first`,
  );
});

test('the roll-off can be skipped, and comes back after a reload until it is over', async ({
  page,
}) => {
  const { save } = newGame((e) => e.startingPlayer === 0);
  await openWith(page, save);
  await resume(page);
  await page.getByRole('button', { name: 'Roll for first' }).click();
  await expect(dialog(page).locator('.throws')).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.getByRole('button', { name: 'Roll for first' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(dialog(page).getByRole('heading')).toHaveText('You go first');
  await page.getByRole('button', { name: 'Start placing' }).click();
  await expect(page.locator('.banner-mine')).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.locator('[data-target]').first()).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('a new game can be reloaded before anything has happened', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('button', { name: 'Roll for first' })).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.getByRole('button', { name: 'Roll for first' })).toBeVisible();
});

test('nothing on the table changes until the dice can be read', async ({ page }) => {
  await openWith(page, savedPositions().roll, 'slow');
  await resume(page);
  const table = () =>
    page.evaluate(() =>
      ['.opponents', '.hand', '.standing', '#log', '.side'].map(
        (part) => document.querySelector(part)!.textContent,
      ),
    );
  const before = await table();
  await page.keyboard.press('r');
  await expect(page.locator('.throws')).toBeVisible();
  await page.waitForTimeout(700);
  expect(await table()).toEqual(before);
  // Every button says the same, so a 7 looks like any other number.
  const tips = await page.locator('.actions [role=tooltip]').allTextContents();
  expect(new Set(tips)).toEqual(new Set(['The dice are still rolling.']));
  await expect(page.locator('.throws')).toHaveCount(0, { timeout: 8000 });
  expect(await table()).not.toEqual(before);
});

test('my turn is announced at instant speed, and acting takes the banner away', async ({
  page,
}) => {
  await openWith(page, savedPositions().roll, 'instant');
  await resume(page);
  const banner = page.locator('.banner-mine');
  await expect(banner).toBeVisible();
  await expect(page.locator('[aria-live=assertive]')).toHaveText('Your turn.');
  await expect(page.locator('.tray')).toHaveClass(/is-mine/);
  await page
    .locator('.tray')
    .getByRole('button', { name: /^Roll dice/ })
    .click();
  await expect(banner).toHaveCount(0, { timeout: 200 });
});

test('the speed can be changed on the table, during the turns of others', async ({ page }) => {
  await openWith(page, newGame((e) => e.startingPlayer === 1).save, 'normal');
  await resume(page);
  const speed = page.locator('.speed');
  // Older versions saved Medium under another name.
  await expect(speed.getByRole('radio', { name: 'Medium' })).toBeChecked();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Start placing' }).click();
  await speed.getByRole('radio', { name: 'Instant' }).check({ force: true });
  await expect.poll(() => savedMoves(page), { timeout: 3000 }).toBeGreaterThanOrEqual(6);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('.settings').getByRole('radio', { name: 'Instant' })).toBeChecked();
});

test('with reduced motion the roll lies there large, and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWith(page, savedPositions().roll);
  await resume(page);
  await expect(page.locator('.banner-mine')).toBeVisible();
  await page.keyboard.press('r');
  await expect(page.locator('.throws')).toHaveAccessibleName(/^Dice showing \d and \d$/);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(page.locator('.throws')).toHaveCount(0);
  await expect(page.locator('.dice .dice-pair')).toBeVisible();
});
