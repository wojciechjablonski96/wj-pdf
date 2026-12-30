import { expect, test } from '@playwright/test';

import { MIXED, ViewerPage } from './viewer-page';

// Playwright hides the scrollbars of Chromium only. In the other browsers it is an unknown option.
test.use({
  launchOptions: async ({ browserName }, use) => {
    await use(browserName === 'chromium' ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {});
  },
});

/** The space around a page that is as large as it can be, on both sides together. */
const SPACE = 32;

/** The space on each side of the current page, inside the scrollbars. */
function spaceAround(viewer: ViewerPage, page: number) {
  return viewer.page.evaluate((title) => {
    const scroller = document.querySelector('.wj-pdf-scroller')!;
    const window = scroller.getBoundingClientRect();
    const text = [...document.querySelectorAll('.wj-pdf-text')].find(
      (one) => one.querySelector('span')?.textContent === title,
    );
    const box = text?.closest('.wj-pdf-page')?.getBoundingClientRect();
    if (!box) return null;
    const left = box.left - window.left;
    const top = box.top - window.top;
    const right = scroller.clientWidth - left - box.width;
    const bottom = scroller.clientHeight - top - box.height;
    return { left, top, right, bottom };
  }, `Page ${page}`);
}

async function isWhole(viewer: ViewerPage, page: number): Promise<void> {
  await expect
    .poll(async () => {
      const space = await spaceAround(viewer, page);
      if (!space) return 'not there';
      const { left, top, right, bottom } = space;
      // Browsers round the scroll and the sizes to 1 px.
      if (Math.min(left, top, right, bottom) < SPACE / 2 - 1.5) return 'cut';
      return Math.min(left + right, top + bottom) > SPACE + 1.5 ? 'small' : 'whole';
    })
    .toBe('whole');
  expect((await viewer.get()).page).toBe(page);
}

for (const [shape, width, height] of [
  ['wide', 1400, 700],
  ['tall', 500, 900],
] as const) {
  test(`page fit shows the whole page in a ${shape} window, turned or not`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const viewer = new ViewerPage(page);
    await viewer.start();
    await viewer.read({ src: MIXED, zoom: 'page-fit' });
    for (const number of [1, 2, 3, 4, 5, 6]) {
      await viewer.goTo(number);
      await isWhole(viewer, number);
    }
    for (const rotation of [90, 180, 270, 0] as const) {
      await viewer.turn(rotation);
      await isWhole(viewer, 6);
    }
    expect(viewer.problems).toEqual([]);
  });

  test(`page fit goes to the start of the page in a ${shape} window`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const viewer = new ViewerPage(page);
    await viewer.start();
    await viewer.read({ src: MIXED, zoom: 2 });
    await viewer.goTo(3, 0.6);
    await viewer.set({ zoom: 'page-fit' });
    await isWhole(viewer, 3);
    expect((await viewer.get()).zoom).toBe('page-fit');
  });
}
