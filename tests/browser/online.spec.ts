import { expect, test, type Browser, type Page } from '@playwright/test';
import { PeerServer } from 'peer';
import { watchForErrors } from './player.ts';

/** A meeting service of our own, so that the tests need no internet. */
const PORT = 9217;
let service: ReturnType<typeof PeerServer>;
test.beforeAll(async () => {
  await new Promise<void>((resolve) => {
    service = PeerServer({ port: PORT, path: '/' }, () => resolve());
  });
});
test.afterAll(() => (service as unknown as { close?: () => void }).close?.());
// They share the service.
test.describe.configure({ mode: 'serial' });

/** Someone at a computer of their own. */
const person = async (browser: Browser, name: string, settings: object = {}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(
    ([port, chosen]) => {
      localStorage.setItem('tidehold.meeting', `localhost:${port}`);
      if (!localStorage.getItem('tidehold.settings'))
        localStorage.setItem('tidehold.settings', chosen as string);
    },
    [PORT, JSON.stringify({ speed: 'instant', ...settings })],
  );
  const page = await context.newPage();
  const errors = watchForErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play online' }).click();
  return { page, errors, context, name };
};
type Person = Awaited<ReturnType<typeof person>>;

const codeOf = async (page: Page) => (await page.locator('.room-code b').innerText()).trim();
const create = async ({ page, name }: Person) => {
  await page.getByRole('button', { name: 'Create a room' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
};
const join = async ({ page, name }: Person, code: string) => {
  await page.getByRole('button', { name: 'Join a room' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Room code').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Join', exact: true }).click();
};
const start = async (page: Page) => {
  await page.getByRole('button', { name: /Skip|Start placing/ }).click();
  const placing = page.getByRole('button', { name: 'Start placing' });
  if (await placing.count()) await placing.click();
};

/** Does whatever the coach says in every window until `done` holds. */
const followCoach = async (pages: Page[], done: () => Promise<boolean>) => {
  for (let i = 0; i < 900 && !(await done()); i++)
    for (const page of pages) {
      const advice = page.getByRole('button', { name: 'Do this' });
      if (await advice.isVisible()) await advice.click({ timeout: 1000 }).catch(() => undefined);
    }
  expect(await done()).toBe(true);
};
const turnOf = (page: Page) => page.locator('.log-turn').count();

test('friends join by code, play, drop out and come back', async ({ browser }) => {
  const host = await person(browser, 'Robin', { guide: 'coach' });
  await create(host);
  await expect(host.page.getByRole('heading', { name: 'Your room' })).toBeVisible();
  const code = await codeOf(host.page);
  expect(code).toMatch(/^[A-Z]{5}$/);

  const sam = await person(browser, 'Sam', { guide: 'coach' });
  await join(sam, code);
  await expect(sam.page.getByRole('heading', { name: 'Robin’s room' })).toBeVisible();
  const ana = await person(browser, 'Ana', { guide: 'coach' });
  await join(ana, code);
  for (const { page } of [host, sam, ana])
    await expect(page.locator('.room-seats')).toContainText(/Robin.*Sam.*Ana.*Bot/s);

  // What the host chooses, the others see.
  await host.page.getByRole('button', { name: 'More points to win' }).click();
  await expect(sam.page.getByText(/first to 11 points/)).toBeVisible();

  // Sam takes purple, which nobody else can have after that.
  await sam.page.getByRole('radio', { name: 'Purple' }).click({ force: true });
  await expect(ana.page.getByRole('radio', { name: 'Purple, taken by Sam' })).toBeDisabled();
  await expect(host.page.getByRole('radio', { name: 'Purple, taken by Sam' })).toBeDisabled();

  await host.page.getByRole('button', { name: 'Start game' }).click();
  const pages = [host.page, sam.page, ana.page];
  for (const page of pages) await start(page);
  // Everyone sits first at their own table, and has their own color on every screen.
  await expect(sam.page.locator('.player-panel h3')).toHaveText(['You', 'Ana', /./, 'Robin']);
  await expect(ana.page.locator('.game')).toHaveAttribute('data-color', '2');
  await expect(sam.page.locator('.game')).toHaveAttribute('data-color', '6');
  await sam.page.getByRole('button', { name: 'Emotes' }).click();
  await sam.page.getByRole('button', { name: 'Good luck!' }).click();
  await expect(host.page.locator('.emote-bubble')).toContainText('Sam: Good luck!');
  await expect(sam.page.locator('.emote-bubble')).toContainText('You: Good luck!');
  await followCoach(pages, async () => (await turnOf(host.page)) > 8);
  // They all see the same island with the same pieces on it.
  await expect
    .poll(async () => {
      const counts = await Promise.all(
        pages.map((page) => page.locator('.piece-house, .house').count()),
      );
      return new Set(counts).size;
    })
    .toBe(1);

  // Sam's computer goes down. The seat waits, and a bot can play on.
  const samsState = await sam.context.storageState();
  await sam.page.close();
  const letBot = host.page.getByRole('button', { name: 'Let a bot play for them' });
  await expect(letBot).toBeVisible({ timeout: 40_000 });
  await letBot.click();
  await expect(host.page.locator('.player-panel h3').nth(1)).toHaveText('Sam (bot)');
  const before = await turnOf(host.page);
  await followCoach([host.page, ana.page], async () => (await turnOf(host.page)) > before + 3);

  expect(samsState.origins[0]!.localStorage.some(({ name }) => name === 'tidehold.player')).toBe(
    true,
  );
  const again = await sam.context.newPage();
  await again.goto('/');
  await again.getByRole('button', { name: 'Play online' }).click();
  // Name and code are still there.
  await again.getByRole('button', { name: 'Join a room' }).click();
  await expect(again.getByLabel('Your name')).toHaveValue('Sam');
  await again.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(again.locator('.player-panel').first()).toContainText('You');
  await expect(host.page.locator('.player-panel h3').nth(1)).toHaveText('Sam');

  // The host saves for later and opens the room again; the others find their way back.
  await host.page.locator('.menu-button').click();
  await host.page.getByRole('button', { name: 'Save For Later' }).click();
  await expect(ana.page.getByRole('dialog')).toContainText('The host closed the room');
  await ana.page.getByRole('button', { name: 'Back to the start' }).click();
  await host.page.getByRole('button', { name: 'Reopen' }).click();
  await expect(host.page.locator('.player-panel').first()).toBeVisible({ timeout: 20_000 });
  await ana.page.getByRole('button', { name: 'Join a room' }).click();
  await ana.page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(ana.page.locator('.player-panel').first()).toBeVisible({ timeout: 20_000 });

  // Quitting ends it for good.
  await host.page.locator('.menu-button').click();
  await host.page.getByRole('button', { name: 'QUIT' }).click();
  await host.page.getByRole('button', { name: 'Quit', exact: true }).click();
  await expect(host.page.getByRole('button', { name: 'Reopen' })).toHaveCount(0);
  for (const { errors } of [host, sam, ana]) expect(errors).toEqual([]);
});

test('a wrong code is explained, and the host can rule out the coach and remove a player', async ({
  browser,
}) => {
  const guest = await person(browser, 'Kim', { guide: 'coach' });
  await join(guest, 'QQQQQ');
  // The island keeps building itself until the answer comes.
  await expect(guest.page.getByRole('heading', { name: 'Joining room QQQQQ…' })).toBeVisible();
  await expect(guest.page.locator('.splash-island')).toBeVisible();
  await expect(guest.page.getByRole('status')).toContainText('no open room with the code QQQQQ', {
    timeout: 20_000,
  });
  await expect(guest.page.locator('.splash-island')).toHaveCount(0);
  await guest.page.getByRole('button', { name: 'Back' }).click();

  const host = await person(browser, 'Robin');
  await create(host);
  await expect(host.page.locator('.room-code')).toBeVisible();
  const code = await codeOf(host.page);
  await join(guest, code);
  await host.page.getByRole('button', { name: 'Remove' }).click();
  await expect(guest.page.getByText('The host removed you from the room.')).toBeVisible();
  await guest.page.getByRole('button', { name: 'Back' }).click();
  await join(guest, code);
  await host.page.getByRole('checkbox', { name: /Allow the coach/ }).uncheck({ force: true });
  await expect(guest.page.getByText('No coach.')).toBeVisible();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await start(guest.page);
  await expect(guest.page.locator('.tray')).toBeVisible();
  await expect(guest.page.getByRole('region', { name: 'Coach' })).toHaveCount(0);
});

test('creating and joining have a screen each, and a name has to be a proper one', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  for (const [width, height] of [
    [1920, 950],
    [1280, 720],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.getByRole('button', { name: 'Play online' }).click();
    for (const name of ['Back', 'Create a room', 'Join a room', 'Play solo'])
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Create a room' }).click();
    await expect(page.getByLabel('Room code')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Join a room' }).click();
    await expect(page.getByRole('button', { name: 'Join' })).toBeInViewport({ ratio: 1 });
  }
  const name = page.getByLabel('Your name');
  const go = page.getByRole('button', { name: 'Join' });
  await page.getByLabel('Room code').fill('ab-cde9');
  await expect(page.getByLabel('Room code')).toHaveValue('ABCDE');
  for (const [typed, kept, note] of [
    ['x', 'x', 'at least 2'],
    ['<12>', '12', 'at least one letter'],
    ['You', 'You', 'already uses'],
  ] as const) {
    await name.fill(typed);
    await expect(name).toHaveValue(kept);
    await expect(page.locator('#name-note')).toContainText(note);
    await expect(go).toHaveAttribute('aria-disabled', 'true');
  }
  await name.fill('A name that goes on and on');
  await expect(name).toHaveValue('A name that go');
  await name.fill('');
  await name.pressSequentially('Uncle Bob');
  await expect(name).toHaveValue('Uncle Bob');
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Play solo' }).click();
  await expect(page.getByRole('heading', { name: 'Play solo' })).toBeVisible();
  expect(errors).toEqual([]);
});
