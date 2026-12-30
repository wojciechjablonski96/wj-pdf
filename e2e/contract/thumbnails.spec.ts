import { expect, type Locator, type Page } from '@playwright/test';

import { ROTATED, SMALL, TEXT } from './viewer-page';
import { test } from './viewer-test';

const papers = (page: Page) => page.locator('.wj-pdf-thumbnail');

/** Whether the drawing has something dark on it, and where it is in its paper. */
function drawingOf(paper: Locator) {
  return paper.evaluate((element) => {
    const canvas = element.querySelector('canvas');
    if (!canvas?.width) return null;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const [outer, inner] = [element, canvas].map((each) => each.getBoundingClientRect());
    return {
      hasInk: data.some((red, i) => i % 4 === 0 && red < 128 && data[i + 3] > 200),
      left: Math.round(inner.left - outer.left),
      right: Math.round(outer.right - inner.right),
      isLandscape: inner.width > inner.height,
    };
  });
}

test('draws the pages in elements of the app, and turns them', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, thumbnails: 4 });
  // The document has three pages.
  await expect(papers(page)).toHaveCount(4);
  const first = papers(page).first();
  await expect.poll(() => drawingOf(first)).toMatchObject({ hasInk: true, isLandscape: false });
  await expect.poll(() => drawingOf(papers(page).nth(2))).toMatchObject({ hasInk: true });
  expect(await papers(page).nth(3).locator('canvas').count()).toBe(0);
  const { left, right } = (await drawingOf(first))!;
  expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  await expect(first).toHaveText('');

  const before = (await viewer.get()).pageSize!;
  await viewer.set({ rotation: 90 });
  await expect.poll(() => drawingOf(first)).toMatchObject({ hasInk: true, isLandscape: true });
  const after = (await viewer.get()).pageSize!;
  expect([after.width, after.height]).toEqual([before.height, before.width]);
  expect(await viewer.told('pageFailed')).toEqual([]);
});

test('follows to another document', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, thumbnails: 2 });
  await expect.poll(() => drawingOf(papers(page).nth(1))).toMatchObject({ hasInk: true });
  await viewer.set({ src: ROTATED });
  await expect.poll(async () => (await viewer.get()).status).toBe('ready');
  await expect.poll(() => drawingOf(papers(page).first())).toMatchObject({ hasInk: true });
});
