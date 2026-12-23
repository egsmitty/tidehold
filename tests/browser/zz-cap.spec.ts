import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { robbingHex, savedPositions } from './positions.ts';
import { openWith, resume } from './saves.ts';
import { entropyFor, scriptBots, stateOf, winningGame } from './script.ts';
const cast = async (page: any, name: string, ms: number, go: () => Promise<unknown>) => {
  const dir = `.cache/motion/${name}`;
  mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const shots: { t: number; data: string }[] = [];
  cdp.on('Page.screencastFrame', (f: any) => {
    shots.push({ t: f.metadata.timestamp, data: f.data });
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70 });
  await go();
  await page.waitForTimeout(ms);
  await cdp.send('Page.stopScreencast');
  const t0 = shots[0]!.t;
  for (const s of shots)
    writeFileSync(`${dir}/${String(Math.round((s.t - t0) * 1000)).padStart(5, '0')}.jpg`, Buffer.from(s.data, 'base64'));
};
test('robbery', async ({ page }) => {
  const save = savedPositions().robbed;
  const s = stateOf(save);
  await scriptBots(page, [{ type: 'moveRobber', player: s.activePlayer, hex: robbingHex(s)! }]);
  await openWith(page, save, 'medium');
  await cast(page, 'robbery', 5000, () => resume(page));
});
test('seven', async ({ page }) => {
  const save = savedPositions().botEnds;
  const n = structuredClone(stateOf(save));
  n.activePlayer = 2; n.phase = { kind: 'beforeRoll' };
  await scriptBots(page, [{ type: 'endTurn', player: 1 }, { type: 'roll', player: 2 }], entropyFor(n, (t) => t === 7));
  await openWith(page, save, 'medium');
  await cast(page, 'seven', 5000, () => resume(page));
});
test('six', async ({ page }) => {
  const save = savedPositions().botEnds;
  const n = structuredClone(stateOf(save));
  n.activePlayer = 2; n.phase = { kind: 'beforeRoll' };
  await scriptBots(page, [{ type: 'endTurn', player: 1 }, { type: 'roll', player: 2 }], entropyFor(n, (t) => t === 6 || t === 8));
  await openWith(page, save, 'medium');
  await cast(page, 'six', 6000, () => resume(page));
});
test('knight', async ({ page }) => {
  await scriptBots(page, []);
  await openWith(page, savedPositions().knightCard, 'medium');
  await resume(page);
  await page.locator('.dev-card', { hasText: 'Knight' }).click();
  await page.waitForTimeout(900);
  await cast(page, 'knight', 1500, () => page.getByRole('button', { name: /^Play Knight/ }).click());
});
test('win', async ({ page }) => {
  const { save, action } = winningGame();
  await scriptBots(page, []);
  await openWith(page, save, 'medium');
  await resume(page);
  await page.locator('.build', { hasText: action.type === 'buildCity' ? 'City' : 'Settlement' }).click();
  await page.locator(`[data-target="${(action as any).vertex}"]`).click();
  await cast(page, 'win', 6000, () => page.getByRole('button', { name: /^Confirm/ }).click());
});
