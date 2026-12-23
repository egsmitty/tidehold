import type { Page } from '@playwright/test';

export const SAVE_KEY = 'tidehold.autosave';

/** Puts a save in place before the page first loads, but not again when it is reloaded. */
export const openWith = async (
  page: Page,
  save: string,
  speed = 'medium',
  moreSettings: object = {},
): Promise<void> => {
  await page.addInitScript(
    ([key, text, settings]) => {
      if (sessionStorage.getItem('placed')) return;
      sessionStorage.setItem('placed', 'yes');
      localStorage.setItem(key!, text!);
      localStorage.setItem('tidehold.settings', settings!);
    },
    [SAVE_KEY, save, JSON.stringify({ speed, ...moreSettings })],
  );
  await page.goto('/');
};

export const resume = (page: Page) => page.getByRole('button', { name: 'Resume' }).click();

export const savedMoves = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).actions.length as number, SAVE_KEY);
