import { test } from '@playwright/test';
import { savedPositions } from './positions.ts';
import { openWith, resume } from './saves.ts';
import { scriptBots } from './script.ts';
for (let i = 0; i < 5; i++)
  test(`dbg ${i}`, async ({ page }) => {
    await scriptBots(page, []);
    await openWith(page, savedPositions().knightCard, 'fast');
    await resume(page);
    const info = (l: string) =>
      page.evaluate((l) => {
        const r = (s: string) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b && [b.x, b.y, b.width, b.height].map(Math.round).join(); };
        let low: string[] = [];
        for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.bottom + scrollY > innerHeight + 5 && b.width) low.push(`${e.tagName}.${e.getAttribute('class')}:${Math.round(b.bottom + scrollY)}`); }
        return `${l} scroll ${scrollY}/${document.documentElement.scrollHeight} face ${r('.card-view .card-face')} view ${r('.card-view')} fly ${r('.flying-played')} low ${low.slice(0, 6)}`;
      }, l);
    const out = [await info('open')];
    await page.locator('.dev-card', { hasText: 'Knight' }).click();
    out.push(await info('clicked'));
    await page.waitForTimeout(500);
    out.push(await info('read'));
    await page.getByRole('button', { name: /^Play Knight/ }).click();
    out.push(await info('played'));
    console.log(out.join('\n'));
  });
