import { mergeConfig } from 'vitest/config';
import base from '../../vite.config.ts';

export default mergeConfig(base, {
  // Its own cache, so that tests can run while `npm run dev` is open: Vite allows one server each.
  cacheDir: 'node_modules/.vite-browser',
  // Saving a file must not reload a page in the middle of a test.
  server: { hmr: false },
});
