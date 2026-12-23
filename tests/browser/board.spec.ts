import { expect, test, type Locator, type Page } from '@playwright/test';
import { savedPositions } from './positions.ts';
import { openWith, resume } from './saves.ts';

const saves = savedPositions();

const boxes = (locator: Locator) =>
  locator.evaluateAll((all) =>
    all.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
type Box = Awaited<ReturnType<typeof boxes>>[number];

const middle = ({ left, right, top, bottom }: Box) => ({
  x: (left + right) / 2,
  y: (top + bottom) / 2,
});
const overlap = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;

const open = async (page: Page, save: string, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await openWith(page, save, 'instant');
  await resume(page);
};

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
] as const) {
  test(`marks for roads are small and lie under the buildings at ${width} wide`, async ({
    page,
  }) => {
    await open(page, saves.roadCard, width, height);
    await page.keyboard.press('b');
    const marks = page.locator('.target-mark');
    await expect(marks.first()).toBeVisible();
    const [roads, spots] = [
      await boxes(page.locator('.board-play [aria-label*="road"][role="img"] .piece')),
      await boxes(marks),
    ];
    const longest = (all: Box[]) =>
      Math.max(...all.map((box) => Math.hypot(box.right - box.left, box.bottom - box.top)));
    expect(roads.length).toBeGreaterThan(0);
    expect(longest(spots)).toBeLessThan(longest(roads));

    const onTop = await page.evaluate(() => {
      const spots = document.querySelector('.target')!.parentElement!;
      const house = document.querySelector('[role="img"][aria-label*="settlement"]')!;
      return Boolean(spots.compareDocumentPosition(house) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(onTop).toBe(true);
  });

  test(`the robber stands on its number and shows it when pointed at, at ${width} wide`, async ({
    page,
  }) => {
    await open(page, saves.richTurn, width, height);
    const body = page.locator('.robber-body');
    const robber = middle((await boxes(body))[0]!);
    const chips = (await boxes(page.locator('.chip'))).map(middle);
    const away = Math.min(...chips.map(({ x, y }) => Math.hypot(x - robber.x, y - robber.y)));
    expect(away).toBeLessThan(8);
    await expect(body).toHaveCSS('opacity', '1');
    await page.mouse.move(robber.x, robber.y);
    await expect(body).toHaveCSS('opacity', '0.2');
  });
}

test('in a low window the prompt covers no hex, harbor or spot', async ({ page }) => {
  await open(page, saves.roadCard, 1280, 720);
  await page.keyboard.press('b');
  await page.locator('.target').first().click();
  await expect(page.getByRole('button', { name: /^Confirm/ })).toBeVisible();
  const [prompt] = await boxes(page.locator('.prompt'));
  const things = [
    ...(await boxes(page.locator('.target-mark'))),
    ...(await boxes(page.locator('.harbor-rate'))),
    ...(await boxes(page.locator('.chip'))),
  ];
  expect(things.length).toBeGreaterThan(27);
  expect(things.filter((thing) => overlap(thing, prompt!))).toEqual([]);
});

test('a chosen settlement spot says what it earns and lights its hexes', async ({ page }) => {
  await open(page, saves.builder, 1440, 900);
  await page.keyboard.press('2');
  await expect(page.locator('.hex-paying')).toHaveCount(0);
  await page.locator('.target').first().click();
  await expect(page.getByRole('status')).toHaveText(
    /^Build a settlement here\? \d+ dots?: (wood|brick|sheep|wheat|rock)(, (wood|brick|sheep|wheat|rock))*\.$/,
  );
  expect(await page.locator('.hex-paying').count()).toBeGreaterThan(0);
});
