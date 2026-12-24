import { expect, type Locator, type Page } from '@playwright/test';

/** Collects anything the page complains about. */
export const watchForErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  return errors;
};

/** Dice are truly random in the game. Tests replace the browser's source to be repeatable. */
export const fixRandomness = (page: Page, seed: number) =>
  page.addInitScript((start) => {
    let state = start >>> 0;
    const next = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (t ^ (t >>> 14)) >>> 0;
    };
    crypto.getRandomValues = (array) => {
      const numbers = array as unknown as Uint32Array;
      for (let i = 0; i < numbers.length; i++) numbers[i] = next();
      return array;
    };
  }, seed);

export const startGame = async (page: Page, options: { target?: number } = {}): Promise<void> => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Instant' }).check();
  await page.getByRole('checkbox', { name: /Show how good/ }).check();
  await page.getByRole('button', { name: 'Close' }).click();
  for (const easy of await page.getByRole('radio', { name: 'Easy' }).all()) await easy.check();
  for (let points = 10; points > (options.target ?? 10); points--)
    await page.getByRole('button', { name: 'Less points to win' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await rollForFirst(page);
};

/** Goes through the roll-off. A tie for first place means throwing again. */
export const rollForFirst = async (page: Page): Promise<void> => {
  const dialog = page.locator('.roll-off');
  const button = dialog.locator('.button-primary:not([aria-disabled])');
  await expect(dialog).toBeVisible();
  await expect(async () => {
    // It may have closed just after the last look.
    if ((await dialog.count()) > 0) await button.click({ timeout: 1000 });
    await expect(dialog).toHaveCount(0, { timeout: 100 });
  }).toPass();
};

const usable = (page: Page, name: string): Locator =>
  page.locator('.tray button:not([aria-disabled])', { hasText: name });

const confirmBestSpot = async (page: Page): Promise<void> => {
  const spots = page.locator('[data-target]');
  const read = () =>
    spots.evaluateAll((all) => all.map((spot) => spot.getAttribute('aria-label') ?? ''));
  const labels = await read();
  // Online, the host's answer to the last move can arrive between two looks.
  if (labels.length === 0) return;
  const pips = labels.map((label) => Number(/(\d+) pips/.exec(label)?.[1] ?? 0));
  try {
    await spots.nth(pips.indexOf(Math.max(...pips))).click({ timeout: 4000 });
  } catch (error) {
    // The same answer can take the spots away under the pointer. Spots that stayed must work.
    if ((await read()).join() === labels.join()) throw error;
    return;
  }
  await page.getByRole('button', { name: /^Confirm/ }).click();
};

/** Clicks cards in the hand until enough are chosen, and gives them up. */
export const discardAnything = async (page: Page): Promise<void> => {
  const discard = page.getByRole('button', { name: 'Discard', exact: true });
  while ((await discard.getAttribute('aria-disabled')) !== null)
    await page.locator('.slot-pick:not([aria-disabled])').first().click();
  await discard.click();
};

const answerPanel = async (panel: Locator): Promise<void> => {
  const title = await panel.getByRole('heading').first().innerText({ timeout: 3000 });
  // A card to read has the same title as the panel in which it is played.
  if (await panel.locator('.card-face').isVisible()) {
    const play = panel
      .getByRole('button', { name: /^Play/ })
      .and(panel.locator(':not([aria-disabled])'));
    if ((await play.count()) > 0) await play.click();
    else await panel.getByRole('button', { name: /^Close/ }).click();
  } else if (title.startsWith('Discard')) {
    await discardAnything(panel.page());
  } else if (title === 'Steal from') {
    await panel.locator('.victim').first().click();
  } else if (title.endsWith('offers a trade')) {
    await panel.getByRole('button', { name: /^Decline/ }).click();
  } else if (title === 'Market day') {
    await panel.getByRole('button', { name: 'Make no offer' }).click();
  } else if (title === 'Your offer') {
    await expect(panel.locator('.answer-waiting')).toHaveCount(0, { timeout: 20_000 });
    const deal = panel.locator('.answer .button:not([aria-disabled])');
    if ((await deal.count()) > 0) await deal.first().click();
    else await panel.getByRole('button', { name: /Drop it|Withdraw/ }).click();
  } else if (title === 'Trade') {
    // Asks for what one of the goals still needs, in return for the last card that can be given.
    const goal = panel.locator('.goal').first();
    if (await goal.isVisible()) await goal.click();
    const spare = panel.page().locator('.slot-pick:not([aria-disabled])');
    if ((await spare.count()) > 0) await spare.last().click();
    const offer = panel.getByRole('button', { name: 'Offer to everyone' });
    if ((await offer.getAttribute('aria-disabled')) === null) await offer.click();
    else await panel.getByRole('button', { name: /^Close/ }).click();
  } else if (title === 'Harvest') {
    await panel.locator('.pick:not([aria-disabled])').first().click();
    await panel.locator('.pick:not([aria-disabled])').first().click();
    await panel.getByRole('button', { name: 'Play Harvest' }).click();
  } else if (title === 'Monopoly') {
    await panel.locator('.pick').first().click();
    await panel.getByRole('button', { name: /^Collect/ }).click();
  } else {
    throw new Error(`The test player does not know the panel "${title}"`);
  }
};

/**
 * Plays the human's seat by clicking, with a simple plan: build what can be built, try one trade a
 * turn, then end it. Returns when `done` says so.
 */
export const playUntil = async (page: Page, done: () => Promise<boolean>): Promise<number> => {
  let turns = 0;
  let tradedOnTurn = 0;
  while (!(await done())) {
    const panel = page.getByRole('dialog');
    if (await panel.isVisible()) {
      const text = () => panel.innerText({ timeout: 500 }).catch(() => null);
      const before = await text();
      try {
        await answerPanel(panel);
      } catch (error) {
        // Online, someone else's move can close or change a window in the middle of an answer.
        // One that still says the same is stuck.
        const after = await text();
        if (after !== null && after === before) throw error;
      }
    } else if ((await page.locator('[data-target]').count()) > 0) {
      await confirmBestSpot(page);
    } else if (await usable(page, 'Roll dice').isVisible()) {
      await usable(page, 'Roll dice').click();
      turns++;
    } else if (await usable(page, 'End turn').isVisible()) {
      const card = page.locator('.dev-card.is-ready').first();
      if (await card.isVisible()) {
        await card.click();
        continue;
      }
      const wishes = ['City', 'Settlement'];
      if (turns % 2 === 0) wishes.push('Road');
      wishes.push('Buy card');
      let acted = false;
      for (const wish of wishes) {
        const button = usable(page, wish).first();
        if (!(await button.isVisible())) continue;
        await button.click();
        acted = true;
        break;
      }
      if (acted) continue;
      if (tradedOnTurn !== turns) {
        tradedOnTurn = turns;
        // A house rule can close trading once something was built.
        const trade = page.locator('.action-trade:not([aria-disabled])');
        if (await trade.isVisible()) await trade.click();
      } else await usable(page, 'End turn').click();
    } else {
      await page.waitForTimeout(25); // The opponents are playing.
    }
  }
  return turns;
};

/** Changes the speed the way a player does in the middle of a game. */
export const changeSpeed = async (page: Page, speed: 'Slow' | 'Medium' | 'Fast' | 'Instant') => {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.locator('.settings label', { hasText: speed }).first().click();
  await page.getByRole('button', { name: 'Back to the game' }).click();
};
