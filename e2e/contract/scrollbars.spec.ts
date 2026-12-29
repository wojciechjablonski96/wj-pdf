import { expect, test } from '@playwright/test';

import { SMALL, ViewerPage } from './viewer-page';

// Playwright hides the scrollbars of Chromium only. In the other browsers it is an unknown option.
test.use({
  viewport: { width: 600, height: 2220 },
  launchOptions: async ({ browserName }, use) => {
    await use(browserName === 'chromium' ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {});
  },
});

test('the width of the page does not show and hide the scrollbar for ever', async ({ page }) => {
  const viewer = new ViewerPage(page);
  await viewer.start();
  // The three pages need a scrollbar only when there is none.
  await viewer.read({ src: SMALL });
  await expect.poll(async () => (await viewer.top())?.hasInk).toBe(true);
  const zooms = await page.evaluate(async () => {
    const seen = new Set<number>();
    for (let frame = 0; frame < 60; frame++) {
      await new Promise(requestAnimationFrame);
      seen.add(window.host.get().effectiveZoom);
    }
    return [...seen];
  });
  expect(zooms).toHaveLength(1);
});
