import { expect, test, type Locator, type Page } from '@playwright/test';
import { finishedGame } from './finished.ts';
import { watchForErrors } from './player.ts';
import { savedPositions, type Position } from './positions.ts';
import { openWith, resume } from './saves.ts';

/*
 * Presses every control of every screen once, and looks at the whole page after each press. The
 * other tests check that a thing appears; this one checks that nothing else went wrong with it.
 */

const SIZES = [
  { width: 1920, height: 950 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
];

/** Everything that is visibly broken right now, in words. */
const faults = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = [];
    const nameOf = (e: Element) =>
      `${e.tagName.toLowerCase()}.${(e.getAttribute('class') ?? '').split(' ').join('.')} "${(e.textContent ?? '').trim().slice(0, 30)}"`;
    const shown = (e: Element) =>
      e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;

    if (document.documentElement.scrollHeight > innerHeight + 1 && document.querySelector('.game'))
      found.push('the page scrolls behind the table');
    if (document.documentElement.scrollWidth > innerWidth + 1) found.push('the page is too wide');

    for (const e of document.querySelectorAll<HTMLElement>('body *')) {
      if (e instanceof SVGElement || !shown(e)) continue;
      const style = getComputedStyle(e);
      // Only a script can scroll these, and nobody can scroll them back.
      const stuck = (overflow: string) => overflow === 'hidden';
      if (
        (stuck(style.overflowY) && e.scrollTop > 1) ||
        (stuck(style.overflowX) && e.scrollLeft > 1)
      )
        found.push(`slid out of place: ${nameOf(e)}`);
      const scrollsSideways =
        e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(style.overflowX);
      if (scrollsSideways && e.clientWidth > 0) found.push(`scrolls sideways: ${nameOf(e)}`);
    }

    for (const e of top.querySelectorAll<HTMLElement>('button, label, [role=tab], summary, a')) {
      if (!shown(e) || e.closest('.sr-only, [inert]')) continue;
      const box = e.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      for (const child of e.querySelectorAll<HTMLElement>('span, b, small, p')) {
        if (!shown(child) || child.closest('.sr-only, .tip')) continue;
        const text = child.getBoundingClientRect();
        if (text.width > 2 && (text.right > box.right + 12 || text.left < box.left - 12))
          found.push(`text runs out of ${nameOf(e)}`);
      }
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      // In a scrolling list a control may be out of view, or half under a sticky bar.
      let clipped = false;
      for (let up = e.parentElement; up; up = up.parentElement) {
        if (!/auto|scroll|hidden|clip/.test(getComputedStyle(up).overflowY)) continue;
        const view = up.getBoundingClientRect();
        if (y < view.top + 130 || y > view.bottom - 130) clipped = true;
      }
      const hit = document.elementFromPoint(x, y);
      // The bar with Start game stays in view, and the list scrolls away under it.
      if (hit?.closest('.setup-foot') && !e.closest('.setup-foot')) continue;
      if (!clipped && hit && !e.contains(hit) && !hit.contains(e))
        found.push(`${nameOf(e)} is covered by ${nameOf(hit)}`);
    }
    return [...new Set(found)];
  });

const CONTROLS = 'button:not([aria-disabled]):not([disabled]), label, [role=tab], summary';
/** These leave the screen, open a file window or download something. Other tests cover them. */
const LEAVES =
  /Import|Export|Copy bug|Start game|Resume|Play again|Rematch|again|New game|Home|Same setup/;

/** Presses each control inside `area` once, opening the screen again whenever a press closed it. */
const pressAll = async (page: Page, area: string, open: () => Promise<void>) => {
  const problems: string[] = [];
  const controls = (): Locator => page.locator(area).last().locator(CONTROLS);
  await open();
  const look = async (after: string) => {
    await page.waitForTimeout(60);
    for (const fault of await faults(page)) problems.push(`after ${after}: ${fault}`);
  };
  await look('opening');
  const count = await controls().count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    // Every press starts from the same screen, so that one can't get in the way of the next.
    if (i > 0) await open();
    const control = controls().nth(i);
    if (!(await control.isVisible().catch(() => false))) continue;
    const name = (
      (await control.getAttribute('aria-label')) ?? (await control.innerText())
    ).replaceAll('\n', ' ');
    if (LEAVES.test(name)) continue;
    await control.click({ timeout: 3000 }).catch((error: Error) => {
      problems.push(
        `cannot press "${name}": ${/<.*intercepts pointer events/.exec(error.message)?.[0].slice(0, 90) ?? error.message.slice(0, 60)}`,
      );
    });
    await look(`"${name}"`);
  }
  expect([...new Set(problems)]).toEqual([]);
};

const load = async (page: Page, save: string) => {
  await page.goto('/');
  await page.evaluate((saved) => {
    localStorage.setItem('tidehold.autosave', saved);
    localStorage.setItem('tidehold.settings', '{"speed":"instant","guide":"coach"}');
  }, save);
  await page.reload();
  await resume(page);
  await page.waitForTimeout(100);
};

for (const size of SIZES) {
  const at = `at ${size.width}x${size.height}`;
  test.describe(at, () => {
    test.use({ viewport: size, reducedMotion: 'reduce' } as object);

    test('the first screen', async ({ page }) => {
      const errors = watchForErrors(page);
      await pressAll(page, 'main', async () => void (await page.goto('/')));
      for (const sheet of ['Settings', 'How to play'])
        await pressAll(page, 'dialog', async () => {
          await page.goto('/');
          await page.getByRole('button', { name: sheet }).click();
        });
      expect(errors).toEqual([]);
    });

    test('the menu, page by page', async ({ page }) => {
      const errors = watchForErrors(page);
      for (const tab of ['Settings', 'Rules', 'Shortcuts', 'This game'])
        await pressAll(page, 'dialog', async () => {
          await load(page, savedPositions().richTurn);
          await page.locator('.menu-button').click();
          await page.getByRole('tab', { name: tab }).click();
        });
      expect(errors).toEqual([]);
    });

    const tables: Position[] = [
      'roll',
      'richTurn',
      'botOffer',
      'myOffer',
      'discard',
      'robber',
      'stealing',
      'market',
      'pointCard',
    ];
    for (const position of tables)
      test(`the table: ${position}`, async ({ page }) => {
        const errors = watchForErrors(page);
        await pressAll(page, '.game', () => load(page, savedPositions()[position]));
        expect(errors).toEqual([]);
      });

    test('the trade window', async ({ page }) => {
      const errors = watchForErrors(page);
      for (const way of ['Offer to players', 'Ask who can help', 'Trade with supply'])
        await pressAll(page, '.trade-window', async () => {
          await load(page, savedPositions().richTurn);
          await page.keyboard.press('t');
          await page
            .locator('.trade-window')
            .getByRole('radio', { name: way })
            .check({ force: true });
        });
      expect(errors).toEqual([]);
    });

    test('the results', async ({ page }) => {
      const errors = watchForErrors(page);
      await openWith(page, finishedGame(), 'instant');
      await pressAll(page, 'main', async () => {
        await page.goto('/');
        await page.getByRole('button', { name: /Resume|result/i }).click();
        await page.waitForTimeout(300);
      });
      expect(errors).toEqual([]);
    });
  });
}
