import { defineConfig } from '@playwright/test';

import contract from './playwright.config';

const PORT = 4713;
/** The site is in a folder of its host, as on GitHub Pages: an address from the root fails here. */
const SITE = '/wj-pdf/';

/** The tests of the site and of its examples: the same browsers and options of the contract tests. */
export default defineConfig({
  // Not as a first argument: Playwright would start the servers of both.
  ...contract,
  testDir: 'e2e/examples',
  use: { ...contract.use, baseURL: `http://localhost:${PORT}${SITE}examples/` },
  webServer: {
    command: `node e2e/examples/serve.mjs projects/wj-pdf-docs/dist ${SITE} ${PORT}`,
    url: `http://localhost:${PORT}${SITE}`,
    reuseExistingServer: false,
    // Short: it fails when the site is not built (`npm run build:docs`).
    timeout: 10_000,
  },
});
