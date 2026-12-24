import { expect, test, type Page } from '@playwright/test';
import { watchForErrors } from './player.ts';
import { robbingHex, savedPositions } from './positions.ts';
import { openWith, resume } from './saves.ts';
import { entropyFor, scriptBots, stateOf, winningGame } from './script.ts';

const RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'rock'];

/** Notes what the table shows on every frame, from before the page is used. */
const record = (page: Page) =>
  page.evaluate(() => {
    const frames: object[] = [];
    const number = (selector: string) =>
      Number(document.querySelector(selector)?.textContent?.match(/\d+/)?.[0] ?? -1);
    const look = () => {
      const slot = document.querySelector('.slot[data-shaken], .slot') as HTMLElement | null;
      frames.push({
        at: performance.now(),
        cards: number('.hand .pile-label'),
        theirs: [...document.querySelectorAll('.player-panel:not(.is-you)')].map((opponent) =>
          Number(opponent.querySelector('.holdings .count')?.textContent),
        ),
        log: document.querySelector('#log')?.textContent ?? '',
        prompt: document.querySelector('.prompt p')?.textContent ?? '',
        sign: document.querySelector('.banner') !== null,
        dice: document.querySelector('.throws') !== null,
        seven: document.querySelector('.game')?.getAttribute('data-seven') === 'true',
        won: document.querySelector('.game')?.getAttribute('data-won') === 'true',
        lit: document.querySelector('.tray')?.classList.contains('is-mine') ?? false,
        slot: slot !== null,
        shaking: [...document.querySelectorAll('.slot')].some(
          (each) => getComputedStyle(each).transform !== 'none',
        ),
        robber: document.querySelector('.robber-hop')?.getAnimations()[0]?.playState === 'running',
        flying: [...document.querySelectorAll('.flying')].filter(
          (each) => Number(getComputedStyle(each).opacity) > 0,
        ).length,
        over: document.querySelector('.game') === null,
      });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    Object.assign(window, { frames });
  });

interface Frame {
  at: number;
  cards: number;
  theirs: number[];
  log: string;
  prompt: string;
  sign: boolean;
  dice: boolean;
  seven: boolean;
  won: boolean;
  lit: boolean;
  shaking: boolean;
  robber: boolean;
  flying: number;
  over: boolean;
}
const frames = (page: Page) =>
  page.evaluate(() => (window as unknown as { frames: unknown }).frames as Frame[]);

const robbery = async (page: Page, speed: string, settings: object = {}) => {
  const save = savedPositions().robbed;
  const state = stateOf(save);
  const player = state.activePlayer;
  await scriptBots(page, [{ type: 'moveRobber', player, hex: robbingHex(state)! }]);
  await openWith(page, save, speed, settings);
  await page.getByRole('button', { name: 'Resume' }).waitFor();
  await record(page);
  await resume(page);
  return {
    player,
    cards: RESOURCES.reduce((sum, r) => sum + state.players[0]!.hand[r as 'wood'], 0),
  };
};

test('a robbed card stays in your hand, and out of the log, until the robber has landed', async ({
  page,
}) => {
  const errors = watchForErrors(page);
  const { player, cards } = await robbery(page, 'fast');
  await expect(page.locator('.prompt p')).toHaveText(/stole 1 \w+ from you/);
  await expect(page.locator('.prompt p')).not.toHaveText(/stole/, { timeout: 4000 });
  const seen = await frames(page);
  const before = seen.filter(({ robber }) => robber);
  expect(before.length).toBeGreaterThan(3);
  for (const frame of before) {
    expect(frame.cards).toBe(cards);
    expect(frame.prompt).not.toContain('stole');
  }
  const lines = before.map(({ log }) => log.length);
  expect(new Set(lines).size).toBe(1);
  // The slot shakes, then the card goes, and only much later does the thief have it.
  const shakes = seen.findIndex(({ shaking }) => shaking);
  const gone = seen.findIndex((frame) => frame.cards === cards - 1);
  const theirs = (frame: Frame) => frame.theirs[player - 1]!;
  const start = theirs(before[0]!);
  const got = seen.findIndex((frame) => theirs(frame) === start + 1);
  expect(shakes).toBeGreaterThan(0);
  expect(gone).toBeGreaterThan(shakes);
  expect(seen[got]!.at - seen[gone]!.at).toBeGreaterThan(900);
  const news = seen.filter(({ prompt }) => prompt.includes('stole'));
  expect(news.at(-1)!.at - news[0]!.at).toBeGreaterThan(1700);
  expect(errors).toEqual([]);
});

test('skipping a robbery shows the result at once', async ({ page }) => {
  const { cards } = await robbery(page, 'slow');
  await expect(page.locator('.robber-hop')).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.locator('.hand .pile-label')).toContainText(String(cards - 1), {
    timeout: 300,
  });
  await expect(page.locator('.flying[data-path=taken]')).toHaveCount(0, { timeout: 300 });
});

test('with reduced motion a theft is told, and nothing flies or shakes', async ({ page }) => {
  await robbery(page, 'fast', { reducedMotion: true });
  await expect(page.locator('.prompt p')).toHaveText(/stole 1 \w+ from you/);
  const seen = await frames(page);
  expect(seen.some(({ flying, shaking }) => flying > 0 || shaking)).toBe(false);
});

const nextTurn = async (page: Page, wanted: (total: number) => boolean) => {
  const save = savedPositions().botEnds;
  const state = stateOf(save);
  const next = structuredClone(state);
  next.activePlayer = 2;
  next.phase = { kind: 'beforeRoll' };
  await scriptBots(
    page,
    [
      { type: 'endTurn', player: 1 },
      { type: 'roll', player: 2 },
    ],
    entropyFor(next, wanted),
  );
  await openWith(page, save, 'fast');
  await page.getByRole('button', { name: 'Resume' }).waitFor();
  await record(page);
  await resume(page);
  await expect(page.locator('.throws')).toBeVisible();
  await expect(page.locator('.throws')).toHaveCount(0, { timeout: 6000 });
  return frames(page);
};

test('the dice follow the sign at once, and cards leave before the dice are back', async ({
  page,
}) => {
  const seen = await nextTurn(page, (total) => total === 8 || total === 6);
  const sign = seen.find((frame) => frame.sign)!;
  const dice = seen.find((frame) => frame.dice)!;
  expect(dice.at - sign.at).toBeLessThan(500);
  expect(dice.sign).toBe(true);
  expect(seen.some(({ dice: rolling, flying }) => rolling && flying > 0)).toBe(true);
  expect(seen.some(({ seven }) => seven)).toBe(false);
});

test('a 7 turns red and stirs the robber once it lies still', async ({ page }) => {
  const seen = await nextTurn(page, (total) => total === 7);
  const dice = seen.find((frame) => frame.dice)!;
  const seven = seen.find((frame) => frame.seven)!;
  expect(seven.at - dice.at).toBeGreaterThan(900);
  await expect(page.locator('.dice .dice-pair b')).toHaveCSS('color', 'rgb(255, 90, 60)');
  await expect(page.locator('.game')).toHaveAttribute('data-seven', 'false');
});

test('a card you play goes from where you read it into the log', async ({ page }) => {
  await scriptBots(page, []);
  await openWith(page, savedPositions().knightCard, 'fast');
  await resume(page);
  await page.locator('.dev-card', { hasText: 'Knight' }).click();
  const view = page.locator('.card-view');
  await view.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)));
  const face = (await view.locator('.card-face').boundingBox())!;
  await page.getByRole('button', { name: /^Play Knight/ }).click();
  const card = page.locator('.flying-played');
  await expect(card).toBeAttached();
  const path = await card.evaluate(async (element) => {
    const [animation] = element.getAnimations();
    animation!.pause();
    const at = (time: number) => {
      animation!.currentTime = time;
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2, width };
    };
    const { duration } = animation!.effect!.getComputedTiming();
    const log = document.querySelector('#log')!.getBoundingClientRect();
    const result = {
      start: at(0),
      end: at(Number(duration) * 0.8),
      duration: Number(duration),
      log: { left: log.left, right: log.right },
    };
    animation!.play();
    return result;
  });
  expect(Math.abs(path.start.width - face.width)).toBeLessThan(4);
  expect(Math.abs(path.start.x - (face.x + face.width / 2))).toBeLessThan(4);
  expect(Math.abs(path.start.y - (face.y + face.height / 2))).toBeLessThan(4);
  expect(path.end.x).toBeGreaterThan(path.log.left);
  expect(path.end.x).toBeLessThan(path.log.right);
  expect(path.end.width).toBeLessThan(60);
  expect(path.duration).toBeLessThan(600);
  await expect(page.locator('#log')).toContainText(/Played Knight\.$/);
});

const win = async (page: Page, speed: string) => {
  const { save, action } = winningGame();
  await scriptBots(page, []);
  await openWith(page, save, speed);
  await page.getByRole('button', { name: 'Resume' }).waitFor();
  await record(page);
  await resume(page);
  const city = action.type === 'buildCity';
  await page.locator('.build', { hasText: city ? 'City' : 'Settlement' }).click();
  const spot = (action as { vertex: number }).vertex;
  await page.locator(`[data-target="${spot}"]`).click();
  await page.getByRole('button', { name: /^Confirm/ }).click();
};

test('a win is celebrated: a pause, a dark sea, and the buildings hop in turn', async ({
  page,
}) => {
  await win(page, 'fast');
  await expect(page.locator('.game')).toHaveAttribute('data-won', 'true');
  const delays = await page
    .locator('.piece-cheer')
    .evaluateAll((all) =>
      all.map((each) => parseFloat(getComputedStyle(each).animationDelay)).sort((a, b) => a - b),
    );
  expect(delays.length).toBeGreaterThan(2);
  delays.forEach((delay, i) => expect(delay).toBeCloseTo(i * 0.09 * 1.1, 3));
  await expect(page.locator('.sea-shade')).toHaveCSS('opacity', '0.5');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const seen = await frames(page);
  // From the winning move on, the tray never goes brown.
  const start = seen.findIndex(({ won }) => won);
  expect(seen.slice(start - 20).every(({ lit, over }) => lit || over)).toBe(true);
});

test('a click ends the celebration', async ({ page }) => {
  await win(page, 'slow');
  await expect(page.locator('.game')).toHaveAttribute('data-won', 'true');
  await page.locator('.board').click({ position: { x: 20, y: 60 } });
  await expect(page.locator('.piece-cheer, .flying').first()).toBeVisible();
  expect(
    await page
      .locator('.piece-cheer')
      .evaluateAll((all) => all.every((each) => each.getAnimations().length === 0)),
  ).toBe(true);
});
