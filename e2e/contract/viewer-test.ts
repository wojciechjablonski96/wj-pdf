import { expect, test as base } from '@playwright/test';

import { ViewerPage } from './viewer-page';

/** A test with the app of the framework open. It fails when the console has an error. */
export const test = base.extend<{ renderWorker: boolean; viewer: ViewerPage }>({
  renderWorker: [true, { option: true }],
  viewer: async ({ page, renderWorker }, use) => {
    const viewer = new ViewerPage(page);
    await viewer.start({ renderWorker });
    await use(viewer);
    expect(viewer.problems).toEqual([]);
  },
});
