// Starts the packaged desktop app with an empty profile, follows the coach for some turns and saves
// a picture. Usage: node scripts/tryApp.mjs <the program> <picture.png>
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from '@playwright/test';

const [program, picture] = process.argv.slice(2);
const profile = mkdtempSync(join(tmpdir(), 'game-try-'));
const app = await _electron.launch({
  executablePath: resolve(program),
  args: [`--user-data-dir=${profile}`],
});
const page = await app.firstWindow();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
// Before the page's own code runs: the game saves its settings when it starts, over any set later.
await page.addInitScript(() =>
  globalThis.localStorage.setItem('tidehold.settings', '{"speed":"instant","guide":"coach"}'),
);
await page.reload();
await page.getByRole('button', { name: 'Start game' }).click();
for (const name of ['Skip', 'Start placing']) {
  const button = page.getByRole('button', { name });
  if (await button.isVisible()) await button.click();
}
const turns = page.locator('.log-turn');
const until = Date.now() + 60_000;
while ((await turns.count()) < 6 && Date.now() < until) {
  const advice = page.getByRole('button', { name: 'Do this' });
  if (await advice.isVisible()) await advice.click({ timeout: 1000 }).catch(() => undefined);
  await page.waitForTimeout(150);
}
await page.screenshot({ path: picture });
const played = await turns.count();
await app.close();
console.log(`${played} turns, errors: ${JSON.stringify(errors)}`);
process.exit(played >= 6 && errors.length === 0 ? 0 : 1);
