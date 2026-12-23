import { expect, test, type Page } from '@playwright/test';
import { emptyCounts, playReplay } from '../../src/engine/index.ts';
import { RESOURCES, type Action, type Resource } from '../../src/engine/types.ts';
import { readReplay } from '../../src/ui/game/saves.ts';
import { watchForErrors } from './player.ts';
import { savedPositions, type Position } from './positions.ts';
import { SAVE_KEY, openWith, resume } from './saves.ts';

const tradeWindow = (page: Page) => page.locator('.trade-window');
const openTrade = async (page: Page) => {
  await page.locator('.tray .action-trade').click();
  await expect(tradeWindow(page)).toBeVisible();
};
const choose = (page: Page, way: string) =>
  page.getByRole('radio', { name: way }).check({ force: true });
const getButton = (page: Page, resource: Resource) =>
  tradeWindow(page).getByRole('button', { name: `Get 1 ${resource}`, exact: true });
const handCard = (page: Page, resource: Resource) =>
  page.locator('.tray').getByRole('button', { name: `Give 1 ${resource}`, exact: true });
const mat = (page: Page, side: 'You give' | 'You get') =>
  tradeWindow(page).getByRole('region', { name: side });

const stateOf = (save: string) => playReplay(JSON.parse(save)).state;
const withMoves = (save: string, moves: Action[]): string => {
  const replay = JSON.parse(save) as { actions: Action[] };
  return JSON.stringify({ ...replay, actions: [...replay.actions, ...moves] });
};
const one = (resource: Resource, count = 1) => ({ ...emptyCounts(), [resource]: count });
const decline = (player: number): Action => ({
  player,
  type: 'respondTrade',
  response: { kind: 'decline' },
});

const start = async (page: Page, position: Position) => {
  const save = savedPositions()[position];
  await openWith(page, save, 'instant');
  await resume(page);
  return stateOf(save);
};

/** Everything the window says about asking for each resource, with the resource's name taken out. */
const askingFor = async (page: Page, way: string) => {
  const found = [];
  for (const resource of RESOURCES) {
    await openTrade(page);
    await choose(page, way);
    const button = getButton(page, resource);
    let count = 0;
    while ((await button.getAttribute('aria-disabled')) === null && count < 40) {
      await button.click();
      count++;
    }
    const description = await button.getAttribute('aria-describedby');
    const tip = description ? await page.locator(`[id="${description}"]`).innerText() : null;
    const look = await button.getAttribute('class');
    const text = `${await button.innerText()} ${tip}`.replaceAll(resource, 'RESOURCE');
    found.push({ count, look, text, note: await page.locator('.trade-note').innerText() });
    await tradeWindow(page).getByRole('button', { name: 'Close' }).click();
  }
  return found.map(({ note, ...rest }, i) => ({
    ...rest,
    note: note.replaceAll(RESOURCES[i]!, 'RESOURCE'),
  }));
};

test('what can be asked for says nothing about what others hold', async ({ page }) => {
  await start(page, 'noneHeld');
  for (const way of ['Ask who can help', 'Offer to players']) {
    const found = await askingFor(page, way);
    expect(found[0]!.count).toBe(19);
    for (const other of found) expect(other).toEqual(found[0]);
  }
});

test('a one for one offer takes three clicks', async ({ page }) => {
  const errors = watchForErrors(page);
  const { players } = await start(page, 'richTurn');
  const give = RESOURCES.find((r) => players[0]!.hand[r] >= 2)!;
  const want = RESOURCES.find((r) => r !== give)!;
  await openTrade(page);
  await handCard(page, give).click();
  await getButton(page, want).click();
  await expect(mat(page, 'You give')).toHaveAccessibleName(`You give: 1 ${give}`);
  await expect(mat(page, 'You get')).toHaveAccessibleName(`You get: 1 ${want}`);
  await page.getByRole('button', { name: 'Offer to everyone' }).click();
  await expect(page.getByRole('dialog', { name: 'Your offer' })).toBeVisible();
  await expect(page.getByRole('log')).toContainText(`Offered 1 ${give} for 1 ${want}.`);
  expect(errors).toEqual([]);
});

test('cards go back to the hand, and the whole window works by keyboard', async ({ page }) => {
  const { players } = await start(page, 'richTurn');
  const give = RESOURCES.find((r) => players[0]!.hand[r] >= 2)!;
  const held = players[0]!.hand[give];
  const slot = handCard(page, give);
  await page.keyboard.press('t');
  await expect(tradeWindow(page)).toBeFocused();
  await slot.focus();
  await page.keyboard.press('Enter');
  await expect(slot).toContainText(String(held - 1));
  await tradeWindow(page)
    .getByRole('button', { name: `Take back ${give}` })
    .focus();
  await page.keyboard.press('Enter');
  await expect(slot).toContainText(String(held));
  await expect(mat(page, 'You give')).toHaveAccessibleName('You give: nothing');
  await expect(tradeWindow(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(tradeWindow(page)).toHaveCount(0);
});

test('the supply takes the best rate, and says what is missing', async ({ page }) => {
  await start(page, 'richTurn');
  await openTrade(page);
  await choose(page, 'Trade with supply');
  const rates = tradeWindow(page).locator('.card-choice[aria-label^="Give"]');
  await expect(rates).toHaveCount(5);
  await expect(rates.and(page.locator('[aria-disabled]')).first()).toHaveAccessibleDescription(
    /^You need \d/,
  );
  const payable = rates.and(page.locator(':not([aria-disabled])')).first();
  const [, count, give] = /^Give (\d) (\w+)/.exec((await payable.getAttribute('aria-label'))!)!;
  const want = RESOURCES.find((r) => r !== give)!;
  await payable.click();
  await getButton(page, want).click();
  await page.getByRole('button', { name: `Trade ${count} ${give} for 1 ${want}` }).click();
  await expect(page.getByRole('log')).toContainText(
    `You traded ${count} ${give} for 1 ${want} with the supply.`,
  );
});

/** Asks for one of each resource in turn until somebody names a price that can be paid. */
const findPrice = async (page: Page) => {
  const request = page.getByRole('dialog', { name: 'Your request' });
  for (const resource of RESOURCES) {
    await openTrade(page);
    await choose(page, 'Ask who can help');
    await getButton(page, resource).click();
    await page.getByRole('button', { name: 'Ask for prices' }).click();
    await expect(page.getByRole('log')).toContainText(`You asked for 1 ${resource}.`);
    await expect(mat(page, 'You get')).toHaveAccessibleName(`You get: 1 ${resource}`);
    await expect(request.locator('.answer-waiting')).toHaveCount(0, { timeout: 20_000 });
    expect(await request.innerText()).not.toMatch(/counter|terms|accept/i);
    const take = request.locator('.answer .button:not([aria-disabled])');
    if ((await take.count()) > 0) return { take: take.first(), resource };
    await request.getByRole('button', { name: /Withdraw|Drop it/ }).click();
  }
  return null;
};

test('asking for offers brings prices, and taking one makes the trade', async ({ page }) => {
  const errors = watchForErrors(page);
  await start(page, 'richTurn');
  const found = await findPrice(page);
  if (!found) throw new Error('Nobody named a price that could be paid');
  await found.take.click();
  await expect(page.getByRole('log')).toContainText(new RegExp(`for 1 ${found.resource}\\.\\s*$`));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const save = await page.evaluate((key) => localStorage.getItem(key)!, SAVE_KEY);
  expect(readReplay(save).ok).toBe(true);
  expect(errors).toEqual([]);
});

test('a price that is too high says why it cannot be taken', async ({ page }) => {
  const save = savedPositions().richTurn;
  const { players } = stateOf(save);
  const want = RESOURCES.find((r) => players[1]!.hand[r] > 0)!;
  const price = RESOURCES.find((r) => r !== want)!;
  const held = players[0]!.hand[price];
  const asked = withMoves(save, [
    { player: 0, type: 'offerTrade', terms: { give: emptyCounts(), want: one(want) } },
    {
      player: 1,
      type: 'respondTrade',
      response: { kind: 'counter', terms: { give: one(price, held + 1), want: one(want) } },
    },
    decline(2),
    decline(3),
  ]);
  await openWith(page, asked, 'instant');
  await resume(page);
  const answer = page.locator('.answer', { hasText: 'Maren' });
  await expect(answer.locator('.cannot-pay')).toHaveText(
    held === 0 ? `You have no ${price}.` : `You have only ${held} ${price}.`,
  );
  await expect(answer.getByRole('button', { name: /^Take this price/ })).toHaveCount(0);
  await answer.getByRole('button', { name: 'Offer something else' }).click();
  await expect(page.getByRole('radio', { name: 'Offer to players' })).toBeChecked();
  await expect(mat(page, 'You get')).toHaveAccessibleName(`You get: 1 ${want}`);
  await expect(mat(page, 'You give')).toHaveAccessibleName('You give: nothing');
});

test('the window is as wide as its cards need, and steady while you compose', async ({ page }) => {
  const widthOf = async () => (await tradeWindow(page).boundingBox())!.width;
  await start(page, 'richTurn');
  await openTrade(page);
  const composing = await widthOf();
  for (const resource of RESOURCES) await getButton(page, resource).click();
  await expect(tradeWindow(page).locator('.mat-iGet .pile')).toHaveCount(5);
  expect(await widthOf()).toBe(composing);
  await tradeWindow(page).getByRole('button', { name: 'Close' }).click();
  await page.evaluate(
    ([key, save]) => localStorage.setItem(key!, save!),
    [SAVE_KEY, savedPositions().botOffer],
  );
  await page.reload();
  await resume(page);
  await expect(page.getByRole('dialog', { name: /offers a trade$/ })).toBeVisible();
  expect(await widthOf()).toBeLessThan(composing * 0.7);
});

const noTrades = (page: Page) => page.locator('.tray').getByRole('button', { name: 'No trades' });
const movesIn = (page: Page) =>
  page.evaluate(
    (key) => (JSON.parse(localStorage.getItem(key)!) as { actions: Action[] }).actions,
    SAVE_KEY,
  );

test('No trades closes an open offer, and the game goes on without new ones', async ({ page }) => {
  await start(page, 'botOffer');
  const offer = page.getByRole('dialog', { name: /offers a trade$/ });
  await expect(offer).toBeVisible();
  const before = (await movesIn(page)).length;
  await expect(noTrades(page)).toHaveAttribute('aria-pressed', 'false');
  await noTrades(page).click();
  await expect(noTrades(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(offer).toHaveCount(0);
  await expect(async () => {
    expect((await movesIn(page)).length).toBeGreaterThan(before + 1);
  }).toPass();
  expect((await movesIn(page))[before]).toEqual(decline(0));
  await page.reload();
  await resume(page);
  await expect(noTrades(page)).toHaveAttribute('aria-pressed', 'true');
});

test('with No trades on, an offer opens no window and the supply still trades', async ({
  page,
}) => {
  await openWith(page, savedPositions().botOffer, 'instant', { noTrades: true });
  const before = (await movesIn(page)).length;
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.trade-window')) document.body.dataset['sawOffer'] = 'yes';
    }).observe(document.body, { childList: true, subtree: true });
  });
  await resume(page);
  await expect.poll(async () => (await movesIn(page)).length).toBeGreaterThan(before + 1);
  expect(await page.evaluate(() => document.body.dataset['sawOffer'])).toBeUndefined();
  await page.evaluate(
    ([key, save]) => localStorage.setItem(key!, save!),
    [SAVE_KEY, savedPositions().richTurn],
  );
  await page.reload();
  await resume(page);
  await expect(noTrades(page)).toHaveAttribute('aria-pressed', 'true');
  await openTrade(page);
  await choose(page, 'Trade with supply');
  const rate = tradeWindow(page).locator('.has-rate:not([aria-disabled])').first();
  const give = /^Give \d (\w+)/.exec((await rate.getAttribute('aria-label'))!)![1];
  await rate.click();
  await getButton(
    page,
    RESOURCES.find((r) => r !== give)!,
  ).click();
  await page.getByRole('button', { name: /^Trade \d \w+ for 1 \w+$/ }).click();
  await expect(tradeWindow(page)).toHaveCount(0);
  expect((await movesIn(page)).at(-1)).toMatchObject({ type: 'supplyTrade' });
});

test('a request can be changed, and an offer that gives nothing points to asking', async ({
  page,
}) => {
  await start(page, 'richTurn');
  await openTrade(page);
  await getButton(page, 'rock').click();
  await expect(page.getByRole('button', { name: 'Offer to everyone' })).toHaveAccessibleDescription(
    /Ask who can help/,
  );
  await choose(page, 'Ask who can help');
  await page.getByRole('button', { name: 'Ask for prices' }).click();
  await page.getByRole('button', { name: 'Change the request' }).click();
  await expect(page.getByRole('radio', { name: 'Ask who can help' })).toBeChecked();
  await expect(mat(page, 'You get')).toHaveAccessibleName('You get: 1 rock');
});

test('a counter starts from the offer and shows what changed', async ({ page }) => {
  await start(page, 'botOffer');
  await expect(page.getByRole('dialog', { name: /offers a trade$/ })).toBeVisible();
  await page.keyboard.press('c');
  const counter = page.getByRole('dialog', { name: /^Counter / });
  const send = counter.getByRole('button', { name: 'Send counter' });
  await expect(send).toHaveAttribute('aria-disabled', 'true');
  const given = await mat(page, 'You give').getAttribute('aria-label');
  const extra = RESOURCES.find((r) => !given!.includes(r))!;
  await getButton(page, extra).click();
  await expect(counter.locator('.changes')).toContainText(`Get 1 more ${extra}.`);
  await page.keyboard.press('Escape');
  await expect(counter).toHaveCount(0);
  await page.keyboard.press('c');
  await counter.getByRole('button', { name: 'Back to the offer' }).click();
  await expect(page.getByRole('dialog', { name: /offers a trade$/ })).toBeVisible();
});

test('a counter starts with no more than the hand can pay', async ({ page }) => {
  const { players } = await start(page, 'dearOffer');
  await expect(page.getByRole('dialog', { name: /offers a trade$/ })).toBeVisible();
  await page.keyboard.press('c');
  await expect(page.getByRole('dialog', { name: /^Counter / })).toBeVisible();
  const { hand } = players[0]!;
  await expect(mat(page, 'You give')).toHaveAccessibleName('You give: nothing');
  await expect(page.locator('.slot-count')).toHaveText(RESOURCES.map((r) => `${hand[r]} ${r}`));
  await expect(page.getByRole('button', { name: 'Send counter' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [768, 1024],
] as const)
  test(`the window fits at ${width}x${height}, with targets of 44px or more`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'richTurn');
    await openTrade(page);
    for (const way of ['Offer to players', 'Ask who can help', 'Trade with supply']) {
      await choose(page, way);
      const problems = await tradeWindow(page).evaluate((element) => {
        const small = [...document.querySelectorAll('.trade-window :is(button, label), .slot-pick')]
          .filter((target) => {
            const box = target.getBoundingClientRect();
            return Math.min(box.width, box.height) < 44;
          })
          .map((target) => target.textContent);
        const scrolls = element.scrollHeight > element.clientHeight + 1;
        const wide = document.documentElement.scrollWidth > innerWidth;
        return { small, scrolls, wide };
      });
      expect(problems).toEqual({ small: [], scrolls: false, wide: false });
    }
  });
