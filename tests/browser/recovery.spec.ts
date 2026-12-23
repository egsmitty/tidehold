import { expect, test, type Page } from '@playwright/test';
import { startGame, watchForErrors } from './player.ts';
import { savedPositions, type Position } from './positions.ts';

const KEY = 'tidehold.autosave';

/** Puts a save in place before the page first loads, but not again when it is reloaded. */
const openWith = async (page: Page, save: string) => {
  await page.addInitScript(
    ([key, text]) => {
      if (sessionStorage.getItem('placed')) return;
      sessionStorage.setItem('placed', 'yes');
      localStorage.setItem(key!, text!);
    },
    [KEY, save],
  );
  await page.goto('/');
};
const resume = (page: Page) => page.getByRole('button', { name: 'Resume' }).click();
const panel = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const savedMoves = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).actions.length as number, KEY);

/** What the screen shows in each phase, and one click or two that move the game on. */
const PHASES: Record<
  Exclude<Position, 'roll' | 'dearOffer'>,
  { shows: (page: Page) => Promise<void>; act: (page: Page) => Promise<void> }
> = {
  discard: {
    shows: (page) => expect(panel(page, /^Discard \d+ cards?$/)).toBeVisible(),
    act: async (page) => {
      const more = page.locator('.panel button[aria-label^="More"]:not([aria-disabled])');
      while ((await more.count()) > 0) await more.first().click();
      await page.getByRole('button', { name: 'Discard', exact: true }).click();
    },
  },
  robber: {
    shows: (page) => expect(page.getByRole('status')).toHaveText('Move the robber to another hex.'),
    act: async (page) => {
      await page.locator('[data-target]').first().click();
      await page.getByRole('button', { name: /^Confirm/ }).click();
    },
  },
  stealing: {
    shows: (page) => expect(panel(page, 'Steal from')).toBeVisible(),
    act: (page) => page.locator('.victim').first().click(),
  },
  roadBuilder: {
    shows: (page) => expect(page.locator('[data-target]').first()).toBeVisible(),
    act: async (page) => {
      await page.locator('[data-target]').first().click();
      await page.getByRole('button', { name: /^Confirm/ }).click();
    },
  },
  market: {
    shows: (page) => expect(panel(page, 'Market day')).toBeVisible(),
    act: (page) => page.getByRole('button', { name: /Make no offer|Pass|let/i }).click(),
  },
  myOffer: {
    shows: (page) => expect(panel(page, 'Your offer')).toBeVisible(),
    act: (page) => page.getByRole('button', { name: /Withdraw|Drop it/ }).click(),
  },
  botOffer: {
    shows: (page) => expect(panel(page, /offers a trade$/)).toBeVisible(),
    act: (page) => page.getByRole('button', { name: /^Decline/ }).click(),
  },
};

for (const [name, { shows, act }] of Object.entries(PHASES))
  test(`reloading during ${name} loses nothing, and play goes on`, async ({ page }) => {
    const errors = watchForErrors(page);
    await openWith(page, savedPositions()[name as Position]);
    await resume(page);
    await shows(page);
    await page.reload();
    await resume(page);
    await shows(page);
    const before = await savedMoves(page);
    await act(page);
    await expect.poll(() => savedMoves(page)).toBeGreaterThan(before);
    expect(errors).toEqual([]);
  });

test('reloading while dice and cards are in the air keeps the roll', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().roll);
  await resume(page);
  await page
    .locator('.tray')
    .getByRole('button', { name: /^Roll dice/ })
    .click();
  await expect(page.locator('.throws')).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.locator('.throws, .flying')).toHaveCount(0);
  await expect(page.locator('.tray').getByRole('button', { name: /^Roll dice/ })).toHaveCount(0);
  await expect(page.getByRole('log')).toContainText(/You rolled \d+\.\s*[^\n]*$/m);
  expect(errors).toEqual([]);
});

test('skipping lands everything at once, and leaving halfway leaves nothing behind', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().roll);
  await resume(page);
  await page
    .locator('.tray')
    .getByRole('button', { name: /^Roll dice/ })
    .click();
  await expect(page.locator('.throws')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('.throws, .flying')).toHaveCount(0, { timeout: 250 });
  await page.reload();
  await resume(page);
  await page
    .getByRole('button', { name: /^End turn/ })
    .click()
    .catch(() => undefined);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Leave this game' }).click();
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();
  await expect(page.locator('.flying')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  expect(errors).toEqual([]);
});

const good = () => JSON.parse(savedPositions().roll);
for (const [name, save] of [
  ['cut off halfway', () => savedPositions().roll.slice(0, 400)],
  ['not a game', () => '{"hello":1}'],
  ['holding an impossible move', () => JSON.stringify({ ...good(), actions: [{ type: 'fly' }] })],
] as const)
  test(`a save that is ${name} is explained, and a new game still starts`, async ({ page }) => {
    const errors = watchForErrors(page);
    await openWith(page, save());
    await expect(page.getByRole('alert')).toContainText('could not be opened');
    await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
    await startGame(page);
    await expect(page.locator('[data-target]').first()).toBeVisible({ timeout: 20_000 });
    expect(errors).toEqual([]);
  });

for (const [name, script] of [
  ['crashes on every move', "postMessage({type:'ready'});onmessage=()=>{throw new Error('boom')}"],
  ['never answers', "postMessage({type:'ready'});onmessage=()=>{}"],
  ['cannot be loaded', "throw new Error('broken file')"],
] as const)
  test(`the game plays on, and says so, when the bot worker ${name}`, async ({ page }) => {
    await page.route(/bot\.worker/, (route) =>
      route.fulfill({ contentType: 'text/javascript', body: script }),
    );
    await openWith(page, savedPositions().botOffer);
    await resume(page);
    const before = await savedMoves(page);
    // The human's answer is asked for while the other seats' answers come from the stand-in.
    await PHASES.botOffer.shows(page);
    await PHASES.botOffer.act(page);
    await expect.poll(() => savedMoves(page), { timeout: 40_000 }).toBeGreaterThan(before + 3);
    await expect(page.getByRole('alert')).toContainText('bug report');
  });

test('an offer the player cannot pay says why and leads to Decline', async ({ page }) => {
  await openWith(page, savedPositions().dearOffer);
  await resume(page);
  const offer = panel(page, /offers a trade$/);
  await expect(offer.getByText(/^You have no \w+\.$/).first()).toBeVisible();
  await expect(offer.getByRole('button', { name: /^Decline/ })).toBeFocused();
  await expect(offer.getByRole('button', { name: /^Accept/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await offer.getByRole('button', { name: /^Counter/ }).click();
  await expect(panel(page, /^Counter /)).toBeVisible();
});

test('a second click on Roll does not end the turn, and its tip does not linger', async ({
  page,
}) => {
  await openWith(page, savedPositions().roll);
  await resume(page);
  await page
    .locator('.tray')
    .getByRole('button', { name: /^Roll dice/ })
    .dblclick();
  await expect(page.locator('.throws')).toHaveCount(0);
  const lastMove = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).actions.slice(-1)[0].type as string,
    KEY,
  );
  expect(lastMove).toBe('roll');
  const endTurn = page.locator('.tray').getByRole('button', { name: /^End turn/ });
  if ((await endTurn.getAttribute('aria-disabled')) !== null) return; // A 7 comes first.
  await endTurn.click();
  await expect(endTurn).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.tray .tip:visible')).toHaveCount(0);
});
