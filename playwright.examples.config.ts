import { defineConfig } from '@playwright/test';

import contract from './playwright.config';

const PORT = 4713;
/** The site is in a folder of its host, as on GitHub Pages: an address from the root fails here. */
const BASE = '/wj-pdf/examples/';

/** The tests of the examples: the same browsers and options of the contract tests. */
export default defineConfig({
  // Not as a first argument: Playwright would start the servers of both.
  ...contract,
  testDir: 'e2e/examples',
  use: { ...contract.use, baseURL: `http://localhost:${PORT}${BASE}` },
  webServer: {
    command: `node e2e/examples/serve.mjs dist/examples ${BASE} ${PORT}`,
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: false,
    // Short: it fails when the examples are not built (`npm run build:examples`).
    timeout: 10_000,
  },
});
