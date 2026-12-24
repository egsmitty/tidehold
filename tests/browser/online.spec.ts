import { expect, test, type Browser, type Page } from '@playwright/test';
import { PeerServer } from 'peer';
import { playUntil, watchForErrors } from './player.ts';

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
/** Animations are off unless a test is about them. */
const create = async ({ page, name }: Person, speed = 'Instant') => {
  await page.getByRole('button', { name: 'Create a room' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const speeds = page.getByRole('group', { name: 'Game speed for everyone' });
  await expect(speeds.getByRole('radio', { name: 'Medium' })).toBeChecked();
  await speeds.getByRole('radio', { name: speed }).check({ force: true });
};
const join = async ({ page, name }: Person, code: string) => {
  await page.getByRole('button', { name: 'Join a room' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Room code').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Join', exact: true }).click();
};
/** Everyone rolls when it is their turn, and closes the roll-off after that. */
const rollOff = async (pages: Page[]) => {
  await Promise.all(
    pages.map(async (page) => {
      const dialog = page.locator('.roll-off');
      const button = dialog.locator('.button-primary');
      await expect(dialog).toBeVisible();
      await expect(async () => {
        if (await button.isVisible()) await button.click({ timeout: 1000 });
        await expect(dialog).toHaveCount(0, { timeout: 100 });
      }).toPass({ timeout: 90_000 });
    }),
  );
};

/** Plays every window at once until `done` holds. */
const playOn = async (pages: Page[], done: () => Promise<boolean>) => {
  await Promise.all(pages.map((page) => playUntil(page, done)));
};
const turnOf = (page: Page) => page.locator('.log-turn').count();

test('friends join by code, play, drop out and come back', async ({ browser }) => {
  const host = await person(browser, 'Robin');
  await create(host);
  await expect(host.page.getByRole('heading', { name: 'Your room' })).toBeVisible();
  const code = await codeOf(host.page);
  expect(code).toMatch(/^[A-Z]{5}$/);

  const sam = await person(browser, 'Sam');
  await join(sam, code);
  await expect(sam.page.getByRole('heading', { name: 'Robin’s room' })).toBeVisible();
  const ana = await person(browser, 'Ana');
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
  await rollOff(pages);
  // Closing the host's window would stop the game for the others, so the browser asks first.
  const asks = (page: Page) =>
    page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await asks(host.page)).toBe(true);
  expect(await asks(sam.page)).toBe(false);
  // Everyone sits first at their own table, and has their own color on every screen.
  await expect(sam.page.locator('.player-panel h3')).toHaveText(['You', 'Ana', /./, 'Robin']);
  await expect(ana.page.locator('.game')).toHaveAttribute('data-color', '2');
  await expect(sam.page.locator('.game')).toHaveAttribute('data-color', '6');
  await sam.page.getByRole('button', { name: 'Emotes' }).click();
  await sam.page.getByRole('button', { name: 'Good luck!' }).click();
  await expect(host.page.locator('.emote-bubble')).toContainText('Sam: Good luck!');
  await expect(sam.page.locator('.emote-bubble')).toContainText('You: Good luck!');
  await playOn(pages, async () => (await turnOf(host.page)) > 8);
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
  const letBot = host.page.getByRole('button', { name: 'Let a bot play now' });
  await expect(letBot).toBeVisible({ timeout: 40_000 });
  await letBot.click();
  await expect(host.page.locator('.player-panel h3').nth(1)).toHaveText('Sam (bot)');
  const before = await turnOf(host.page);
  await playOn([host.page, ana.page], async () => (await turnOf(host.page)) > before + 3);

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

test('a wrong code is explained, and the host can remove a player', async ({ browser }) => {
  const guest = await person(browser, 'Kim');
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
  await expect(guest.page.locator('.room-seats')).toBeVisible();
  const question = host.page.getByRole('dialog');
  await host.page.getByRole('button', { name: 'Close the room' }).click();
  await question.getByRole('button', { name: 'Stay' }).click();
  await host.page.getByRole('button', { name: 'Remove' }).click();
  await expect(question).toContainText('Remove Kim?');
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(guest.page.getByText('The host removed you from the room.')).toBeVisible();
  await guest.page.getByRole('button', { name: 'Back' }).click();
  await join(guest, code);
  await expect(host.page.locator('.room-seats')).toContainText('Kim');
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await rollOff([host.page, guest.page]);
  await expect(guest.page.locator('.tray')).toBeVisible();
  for (const { errors } of [guest, host]) expect(errors).toEqual([]);
});

test('nobody gets help online, even with every learning aid switched on', async ({ browser }) => {
  const host = await person(browser, 'Robin', {
    guide: 'coach',
    showPips: true,
    studyMode: true,
  });
  const guest = await person(browser, 'Kim', { guide: 'tutorial', showPips: true });
  await create(host);
  await expect(host.page.locator('.room-code')).toBeVisible();
  await expect(host.page.getByText(/coach/i)).toHaveCount(0);
  await join(guest, await codeOf(host.page));
  await expect(guest.page.locator('.room-seats')).toBeVisible();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await rollOff([host.page, guest.page]);

  let placed = 0;
  const lookedAt = async () => {
    for (const { page } of [host, guest]) {
      await expect(page.locator('.guide, .tutor, .coach-button, .coach-mark')).toHaveCount(0);
      await expect(page.getByText('Study mode')).toHaveCount(0);
      const spots = await page
        .locator('[data-target]')
        .evaluateAll((all) => all.map((spot) => spot.getAttribute('aria-label') ?? ''));
      expect(spots.filter((label) => label.includes('pips'))).toEqual([]);
      placed += spots.length;
    }
    return (await turnOf(host.page)) > 2;
  };
  await playOn([host.page, guest.page], lookedAt);
  expect(placed).toBeGreaterThan(0);

  // Neither the key nor the menu brings the coach back.
  await host.page.keyboard.press('s');
  await host.page.locator('.menu-button').click();
  await expect(host.page.getByText(/learning aids are off in online games/)).toBeVisible();
  await expect(host.page.getByRole('radio', { name: 'Coach' })).toHaveCount(0);
  await expect(host.page.getByRole('checkbox', { name: /Study mode|how good/ })).toHaveCount(0);
  await host.page.getByRole('tab', { name: 'Shortcuts' }).click();
  await expect(host.page.getByText('Turn the coach on or off')).toHaveCount(0);
  for (const { errors } of [host, guest]) expect(errors).toEqual([]);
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

test('the host alone sets the speed, and dice, pieces and signs move on every screen', async ({
  browser,
}) => {
  // What each chose for games against the computer does not count here.
  const host = await person(browser, 'Robin', { speed: 'instant' });
  const guest = await person(browser, 'Kim', { speed: 'instant' });
  await create(host, 'Fast');
  await join(guest, await codeOf(host.page));
  await expect(guest.page.getByText(/Speed: fast/)).toBeVisible();
  await host.page.getByRole('radio', { name: '90 s' }).check({ force: true });
  await expect(guest.page.getByText(/Turn timer: 90 s/)).toBeVisible();
  await expect(guest.page.getByRole('radio', { name: 'Slow' })).toHaveCount(0);
  await host.page.getByRole('button', { name: 'Start game' }).click();
  const pages = [host.page, guest.page];
  await rollOff(pages);
  // Everyone sees the same clock.
  for (const page of pages)
    await expect(page.getByRole('timer')).toContainText(/[01]:\d\d/, { timeout: 30_000 });
  await host.page.screenshot({ path: test.info().outputPath('clock.png') });
  for (const page of pages) {
    await page.evaluate(() => {
      const seen = new Set<string>();
      (window as unknown as { seen: Set<string> }).seen = seen;
      const look = () => {
        for (const name of ['throws', 'flying', 'banner-plank'])
          if (document.querySelector(`.${name}`)) seen.add(name);
        requestAnimationFrame(look);
      };
      look();
    });
  }
  await playOn(pages, async () => (await turnOf(host.page)) > 2);
  for (const page of pages) {
    const seen = () =>
      page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen].sort());
    await expect.poll(seen).toEqual(['banner-plank', 'flying', 'throws']);
  }

  await guest.page.locator('.menu-button').click();
  await expect(guest.page.getByText('The host sets it for everyone.')).toContainText('Fast');
  await expect(guest.page.getByRole('radio', { name: 'Slow' })).toHaveCount(0);
  await host.page.locator('.menu-button').click();
  await host.page.getByRole('radio', { name: 'Slow' }).check({ force: true });
  await expect(guest.page.getByText('The host sets it for everyone.')).toContainText('Slow');
  for (const { errors } of [host, guest]) expect(errors).toEqual([]);
});

test('in the roll-off everyone rolls their own dice, and the others watch', async ({ browser }) => {
  const host = await person(browser, 'Robin');
  const guest = await person(browser, 'Kim');
  await create(host, 'Fast');
  await join(guest, await codeOf(host.page));
  await expect(guest.page.locator('.room-seats')).toBeVisible();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  const roll = (page: Page) => page.getByRole('button', { name: 'Roll your dice' });
  const says = (page: Page) => page.locator('.roll-off').getByRole('status');

  // The host is first. The guest can only watch.
  await expect(roll(host.page)).toBeVisible();
  await expect(says(guest.page)).toContainText('Waiting for Robin to roll.');
  await expect(roll(guest.page)).toHaveCount(0);
  await expect(guest.page.locator('.is-next .roller-name')).toHaveText('Robin');
  await guest.page.keyboard.press('Escape');
  await expect(guest.page.locator('.roll-off')).toBeVisible();

  await roll(host.page).click();
  for (const { page } of [host, guest]) await expect(page.locator('.throws')).toBeVisible();
  await expect(says(guest.page)).toContainText('Robin rolls…');
  await expect(roll(guest.page)).toBeVisible();
  await expect(says(host.page)).toContainText('Waiting for Kim to roll.');
  await roll(guest.page).click();
  await expect(host.page.locator('.throws')).toBeVisible();
  await expect(says(host.page)).toContainText('Kim rolls…');

  // Both read the same totals for the two of them.
  const totalOn = (page: Page, name: string) =>
    page.locator('.rollers li', { hasText: name }).locator('.roller-earlier');
  await expect(totalOn(host.page, 'Kim')).toContainText(/Rolled \d+/);
  const kims = await totalOn(host.page, 'Kim').innerText();
  await expect(totalOn(guest.page, 'You')).toHaveText(kims);

  // The bots roll by themselves, and after that the game starts without another click.
  await rollOff([host.page]);
  await expect(guest.page.locator('.roll-off')).toHaveCount(0, { timeout: 60_000 });
  await expect(guest.page.locator('.game-start')).toHaveCount(0, { timeout: 15_000 });
  await expect(guest.page.locator('.tray')).toBeVisible();
  for (const { errors } of [host, guest]) expect(errors).toEqual([]);
});
