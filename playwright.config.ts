import { defineConfig, devices } from '@playwright/test';

const PORT = 5182;

export default defineConfig({
  testDir: 'tests/browser',
  // A whole game takes a while, even with instant opponents.
  timeout: 300_000,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    // Without this a missing button would only show up as the whole game timing out.
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
    // Without the opening animation, which has a test of its own.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://localhost:${PORT}`,
          localStorage: [{ name: 'tidehold.splash', value: 'off' }],
        },
      ],
    },
  },
  webServer: {
    command: `npx vite --config tests/browser/vite.config.ts --port ${PORT} --strictPort`,
    port: PORT,
    // Whatever already runs on this port may be another copy of the app. Better to stop than test it.
    reuseExistingServer: false,
  },
});
