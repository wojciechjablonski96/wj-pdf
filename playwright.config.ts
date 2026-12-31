import { defineConfig, devices } from '@playwright/test';

const PORT = 4710;

/** The contract tests: the same for the host of every framework, in three browser engines. */
export default defineConfig({
  testDir: 'e2e/contract',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  // No retries: a test that passes only the second time is a defect to find.
  retries: 0,
  // Firefox dies when the container of the runner has no more processes to give: 2048, for all the browsers.
  workers: process.env['CI'] ? 4 : undefined,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  // On a machine of the CI, the first drawing of WebKit can take more than 5 seconds. These tests are
  // about what the viewer does, not about how fast it is.
  expect: { timeout: process.env['CI'] ? 15_000 : 5_000 },
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `node e2e/serve.mjs dist/host-angular ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Short: it fails when the host is not built (`npm run build:host`).
    timeout: 10_000,
  },
});
