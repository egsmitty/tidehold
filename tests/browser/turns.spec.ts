import { expect, test, type Page } from '@playwright/test';
import { createGame } from '../../src/engine/index.ts';
import type { GameConfig, GameEvent } from '../../src/engine/types.ts';
import { watchForErrors } from './player.ts';
import { changeSpeed } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, savedMoves } from './saves.ts';

const config: GameConfig = {
  playerCount: 4,
  boardType: 'classic',
  targetPoints: 10,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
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

test('rolling for first throws everyone’s dice together and gives nothing away early', async ({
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
        document.querySelector('.player-panel.is-active, .tray.is-mine, .is-winner') !== null,
        document.querySelector('[data-target]') !== null,
      ];
    });
  const nothing = [false, false, false, false];
  expect(await givesAway()).toEqual(nothing);

  await page.getByRole('button', { name: 'Roll for first' }).click();
  await expect(dialog(page).locator('.throws')).toHaveCount(4);
  await expect(dialog(page).getByRole('button', { name: /^Roll|^Start/ })).toHaveCount(0);
  expect(await givesAway()).toEqual(nothing);
  for (const [player, pair] of event.rolls[0]!.entries())
    await expect(
      seats(page).nth(player).locator('.dice-pair:not([data-hidden=true]) b'),
    ).toHaveText(String(pair![0] + pair![1]));
  await expect(dialog(page).getByRole('heading')).toHaveText('Tobias goes first');
  // The focus comes back to the button that took its place.
  await expect(page.getByRole('button', { name: 'Start placing' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.player-panel.is-active')).toContainText('Tobias');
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
  const mine = event.rolls.map((dice) => dice[0]![0] + dice[0]![1]);
  await expect(seats(page).first()).toContainText(mine.join(', then '));
});

test('the roll-off can be skipped, and comes back after a reload until it is over', async ({
  page,
}) => {
  const { save } = newGame((e) => e.startingPlayer === 0);
  await openWith(page, save);
  await resume(page);
  await page.getByRole('button', { name: 'Roll for first' }).click();
  await expect(dialog(page).locator('.throws').first()).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.getByRole('button', { name: 'Roll for first' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(dialog(page).getByRole('heading')).toHaveText('You go first');
  await page.getByRole('button', { name: 'Start placing' }).click();
  // The deck is shuffled and the game declared open. A click moves on.
  await page.locator('.game-start').click();
  await expect(page.locator('.game-start')).toHaveCount(0);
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
      ['.players', '.hand', '#log', '.side'].map(
        (part) => document.querySelector(part)!.textContent,
      ),
    );
  const before = await table();
  await page.keyboard.press('r');
  await expect(page.locator('.throws')).toBeVisible();
  await page.waitForTimeout(700);
  expect(await table()).toEqual(before);
  // Every move says the same, so a 7 looks like any other number. Refusing trades is no move.
  const tips = await page.locator('.actions [role=tooltip]').allTextContents();
  const reasons = tips.filter((tip) => !tip.includes('offers from opponents'));
  expect(new Set(reasons)).toEqual(new Set(['The dice are still rolling.']));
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

test('the speed can be changed in the menu, during the turns of others', async ({ page }) => {
  await openWith(page, newGame((e) => e.startingPlayer === 1).save, 'normal');
  await resume(page);
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Start placing' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  // Older versions saved Medium under another name.
  await expect(page.getByRole('radio', { name: 'Medium' })).toBeChecked();
  await page.getByRole('button', { name: 'Back to the game' }).click();
  await changeSpeed(page, 'Instant');
  await expect.poll(() => savedMoves(page), { timeout: 3000 }).toBeGreaterThanOrEqual(6);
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

test('the player whose turn it is stands out among the players, me included', async ({ page }) => {
  await openWith(page, savedPositions().roll, 'instant');
  await resume(page);
  const panels = page.locator('.player-panel');
  await expect(panels).toHaveCount(4);
  await expect(panels.first()).toContainText('You');
  await expect(panels.first()).toHaveClass(/is-active/);
  await expect(panels.first()).toContainText('Your turn');
  await expect(page.locator('.player-panel.is-active')).toHaveCount(1);
});

for (const [width, height] of [
  [1280, 600],
  [1024, 640],
  [800, 572],
] as const)
  test(`the roll-off fits a window of ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.getByRole('button', { name: 'Roll for first' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Skip' }).click();
    const start = page.getByRole('button', { name: 'Start placing' });
    await expect(start).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Start placing' }).click();
    await expect(page.locator('.game-start')).toBeVisible();
  });
