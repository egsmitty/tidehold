import { expect, test, type Locator, type Page } from '@playwright/test';
import { playersToAct, RESOURCES } from '../../src/engine/index.ts';
import { HUMAN } from '../../src/ui/game/controller.ts';
import { readReplay } from '../../src/ui/game/saves.ts';
import { changeSpeed, fixRandomness, startGame, watchForErrors } from './player.ts';
import { savedPositions } from './positions.ts';
import { openWith, resume, SAVE_KEY, savedMoves } from './saves.ts';

/** The game as it is saved, played through: throws if any move in it breaks a rule. */
const savedGame = async (page: Page) => {
  const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  const result = readReplay(text ?? '');
  if (!result.ok) throw new Error(result.message);
  return result.game;
};
const movesAfter = async (page: Page, count: number) =>
  (await savedGame(page)).saved.actions.slice(count);
const tray = (page: Page, name: string) => page.locator('.tray button', { hasText: name }).first();
/** End turn does not listen for the first half second, so this tries until the turn has ended. */
const endTurn = async (page: Page) => {
  const before = await savedMoves(page);
  await expect(async () => {
    await tray(page, 'End turn').click({ timeout: 1000 });
    expect(await savedMoves(page)).toBeGreaterThan(before);
  }).toPass();
};
/** The game has come round to something only the human can do, be it a turn, a discard or an answer. */
const waitsForMe = (page: Page) =>
  expect
    .poll(
      async () => {
        const { state } = await savedGame(page);
        return playersToAct(state.phase, state.activePlayer)[0] ?? 'over';
      },
      { timeout: 60_000 },
    )
    .toBe(HUMAN);

/** Rolls in a hurry, twice at once, in a position where the roll is not a 7. */
const rollTwice = async (page: Page, speed: string, twice: (roll: Locator) => Promise<void>) => {
  await fixRandomness(page, 4);
  await openWith(page, savedPositions().roll, speed);
  await resume(page);
  const before = await savedMoves(page);
  await twice(tray(page, 'Roll dice'));
  await expect(tray(page, 'End turn')).not.toHaveAttribute('aria-disabled', /./, {
    timeout: 15_000,
  });
  // Long enough for a stray second press to have ended the turn.
  await page.waitForTimeout(1000);
  const moves = await movesAfter(page, before);
  expect(moves.map(({ player, type }) => `${player} ${type}`)).toEqual(['0 roll']);
};

test('double-clicking Roll dice at Instant speed does not end the turn', ({ page }) =>
  rollTwice(page, 'instant', (roll) => roll.dblclick()));

for (const [key, speed] of [
  ['Enter', 'instant'],
  ['Space', 'medium'],
] as const)
  test(`pressing ${key} twice on Roll dice at ${speed} speed does not end the turn`, ({ page }) =>
    rollTwice(page, speed, async (roll) => {
      await roll.focus();
      await page.keyboard.press(key);
      await page.keyboard.press(key);
    }));

test('double-clicking End turn ends one turn, not two', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 5);
  await openWith(page, savedPositions().richTurn, 'instant');
  await resume(page);
  const before = await savedMoves(page);
  await page.waitForTimeout(600); // End turn does not listen for the first half second.
  await tray(page, 'End turn').dblclick();
  await page.waitForTimeout(1500);
  const mine = (await movesAfter(page, before)).filter(
    ({ player, type }) => player === 0 && (type === 'endTurn' || type === 'roll'),
  );
  expect(mine.map(({ type }) => type)).toEqual(['endTurn']);
  expect(errors).toEqual([]);
});

test('every key at the wrong moment is harmless', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 6);
  const keys = [...'rebhkmtdcas1234?', 'Enter', 'Space', 'Escape', 'Tab', 'ArrowDown', 'Escape'];
  for (const position of ['robber', 'discard', 'stealing', 'market', 'botOffer', 'roll'] as const) {
    await page.goto('/');
    await page.evaluate(
      ([key, save]) => {
        localStorage.setItem(key!, save!);
        localStorage.setItem('tidehold.settings', '{"speed":"instant"}');
      },
      [SAVE_KEY, savedPositions()[position]],
    );
    await page.reload();
    await resume(page);
    for (const key of keys) await page.keyboard.press(key);
    await page.waitForTimeout(300);
    // Whatever the keys did, it was legal, and the game can still be left and picked up.
    await savedGame(page);
    await page.reload();
    await resume(page);
    await expect(page.locator('.tray')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('changing the speed during the opponents’ turns keeps the game whole', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 7);
  await openWith(page, savedPositions().richTurn, 'medium');
  await resume(page);
  await endTurn(page);
  for (const speed of ['Instant', 'Slow', 'Instant'] as const) {
    await page.waitForTimeout(400);
    await changeSpeed(page, speed);
  }
  await waitsForMe(page);
  expect(errors).toEqual([]);
});

test('a replay imported in mid-game takes over cleanly', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().richTurn, 'medium');
  await resume(page);
  await endTurn(page);
  await page.waitForTimeout(500); // A bot is thinking or moving.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByTestId('menu-import').setInputFiles({
    name: 'market.json',
    mimeType: 'application/json',
    buffer: Buffer.from(savedPositions().market),
  });
  await page.getByRole('button', { name: 'Replace it' }).click();
  const market = page.getByRole('dialog', { name: 'Market day' });
  await expect(market).toBeVisible();
  // Nothing from the game that was left may reach this one.
  await page.waitForTimeout(2000);
  await expect(market).toBeVisible();
  await market.getByRole('button', { name: 'Make no offer' }).click();
  const start = JSON.parse(savedPositions().market).actions;
  await expect
    .poll(async () => (await savedGame(page)).saved.actions.length)
    .toBeGreaterThan(start.length);
  expect((await savedGame(page)).saved.actions.slice(0, start.length)).toEqual(start);
  expect(errors).toEqual([]);
});

test('a page hidden during a bot’s turn picks up where it was', async ({ page }) => {
  const errors = watchForErrors(page);
  await fixRandomness(page, 8);
  await openWith(page, savedPositions().richTurn, 'fast');
  await resume(page);
  await endTurn(page);
  await page.waitForTimeout(400);
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setWebLifecycleState', { state: 'frozen' });
  await new Promise((resolve) => setTimeout(resolve, 4000));
  await browser.send('Page.setWebLifecycleState', { state: 'active' });
  await waitsForMe(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** What is in storage: which game, and how far it has come. */
const stored = async (page: Page) => {
  const { seed, actions } = (await savedGame(page)).saved;
  return { seed, moves: actions.length };
};
const place = async (page: Page) => {
  await page.locator('[data-target]').first().click();
  await page.getByRole('button', { name: /^Confirm/ }).click();
};

test('starting a new game asks before the saved one is lost', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'instant');
  const before = await stored(page);
  const start = page.getByRole('button', { name: 'Start game' });
  const question = page.getByRole('dialog', { name: 'Replace your unfinished game?' });
  await start.click();
  await expect(question).toBeVisible();
  // A second Enter keeps the game.
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  expect(await stored(page)).toEqual(before);
  await start.click();
  await question.getByRole('button', { name: 'Replace it' }).click();
  await expect(page.locator('.roll-off')).toBeVisible();
  expect(await stored(page)).toMatchObject({ moves: 0 });
});

test('a game started in a second tab is not written over by the first', async ({ page }) => {
  await startGame(page);
  await expect(page.locator('[data-target]').first()).toBeVisible();
  const first = await stored(page);
  const other = await page.context().newPage();
  // The game does not start over the first one without being told to.
  const replace = other.getByRole('button', { name: 'Replace it' });
  await other.addLocatorHandler(replace, () => replace.click());
  await startGame(other);
  await expect(other.locator('[data-target]').first()).toBeVisible();
  await place(other);
  await expect(other.locator('[data-target]').first()).toBeVisible();
  const second = await stored(other);
  expect(second.seed).not.toBe(first.seed);

  await page.bringToFront();
  await place(page);
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(await stored(page)).toEqual(second);
  await expect(other.getByRole('alert')).toHaveCount(0);
});

test('the same game moved on in a second tab is not set back by the first', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'instant');
  await resume(page);
  const start = await stored(page);
  const other = await page.context().newPage();
  await other.goto('/');
  await resume(other);
  await endTurn(other);
  await expect.poll(async () => (await stored(other)).moves).toBeGreaterThan(start.moves + 1);
  await waitsForMe(other);
  const ahead = await stored(other);

  await page.bringToFront();
  await tray(page, 'End turn').click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(await stored(page)).toEqual(ahead);
});

test('a suggestion can be asked for, explained and played', async ({ page }) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().richTurn, 'instant');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /^Suggest a move/ }).check();
  await page.getByRole('button', { name: 'Close' }).click();
  await resume(page);
  const before = await savedMoves(page);
  await page.getByRole('button', { name: /^Suggest a move/ }).click();
  const advice = page.getByRole('dialog', { name: 'Suggested move' });
  await expect(advice).toBeVisible({ timeout: 15_000 });
  await expect(advice.locator('.suggested')).toHaveText(/\w+/);
  // Asking is free: nothing is played until the player says so.
  expect(await savedMoves(page)).toBe(before);
  await advice.getByRole('button', { name: 'Play this move' }).click();
  await expect(advice).toHaveCount(0);
  await expect.poll(() => savedMoves(page)).toBeGreaterThan(before);
  expect((await movesAfter(page, before))[0]!.player).toBe(HUMAN);
  expect(errors).toEqual([]);
});

test('a counteroffer reaches the bot with the terms on screen, and is answered', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await openWith(page, savedPositions().botOffer, 'instant');
  await resume(page);
  await expect(page.getByRole('dialog', { name: /offers a trade$/ })).toBeVisible();
  const { state } = await savedGame(page);
  if (state.phase.kind !== 'tradePending') throw new Error('There is no offer to counter');
  const { terms } = state.phase;
  const before = await savedMoves(page);
  await page.getByRole('button', { name: /^Counter/ }).click();
  const counter = page.getByRole('dialog', { name: /^Counter / });
  const extra = RESOURCES.find((r) => terms.want[r] === 0 && terms.give[r] === 0)!;
  await counter.getByRole('button', { name: `Get 1 ${extra}`, exact: true }).click();
  await counter.getByRole('button', { name: 'Send counter' }).click();
  await expect(counter).toHaveCount(0);

  const answered = async () =>
    (await movesAfter(page, before)).some(
      ({ player, type }) => player === 1 && (type === 'completeTrade' || type === 'cancelTrade'),
    );
  await expect.poll(answered, { timeout: 20_000 }).toBe(true);
  const mine = (await movesAfter(page, before)).find(({ player }) => player === HUMAN);
  expect(mine).toEqual({
    player: HUMAN,
    type: 'respondTrade',
    // Terms are written from the side of the one who made the offer.
    response: { kind: 'counter', terms: { ...terms, give: { ...terms.give, [extra]: 1 } } },
  });
  expect(errors).toEqual([]);
});

// BUG: `.log ol` scrolls but is not positioned, so the hidden words in its lines (`.sr-only` in
// Phrase.tsx) stretch the page instead. The longer the log, the further the table scrolls away.
test('the page itself never scrolls, however long the log', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'instant');
  await resume(page);
  await expect(tray(page, 'End turn')).toBeVisible();
  const spare = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  expect(spare).toBeLessThanOrEqual(0);
});

test('End turn listens at once when nothing was rolled just before', async ({ page }) => {
  await openWith(page, savedPositions().richTurn, 'instant');
  await resume(page);
  await expect(tray(page, 'End turn')).toBeEnabled();
  const before = await savedMoves(page);
  await page.keyboard.press('e');
  await expect.poll(() => savedMoves(page), { timeout: 400 }).toBeGreaterThan(before);
});
