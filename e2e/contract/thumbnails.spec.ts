import { expect, type Locator, type Page } from '@playwright/test';

import { MIXED, OUTLINE, ROTATED, SMALL, TEXT, type ViewerPage } from './viewer-page';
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

const list = (page: Page) => page.locator('.wj-pdf-thumbnails');
const rows = (page: Page) => page.getByRole('listbox', { name: 'Pages' }).getByRole('option');
const row = (page: Page, number: number) =>
  page.getByRole('option', { name: `Page ${number}`, exact: true });
const marked = (page: Page) => page.locator('.wj-pdf-thumbnails-row[aria-current="page"]');
const paperOf = (found: Locator) => found.locator('.wj-pdf-thumbnail');
const pageOf = async (viewer: ViewerPage) => (await viewer.get()).page;

test('a long document has a few rows, and the mark goes with the reader', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: MIXED, sidePanelOpen: true });
  await expect(marked(page)).toHaveText('1');
  await expect(row(page, 1)).toHaveAttribute(
    'aria-setsize',
    String((await viewer.get()).pageCount),
  );
  expect(await rows(page).count()).toBeLessThan(20);
  await expect.poll(() => drawingOf(paperOf(row(page, 1)))).toMatchObject({ hasInk: true });

  await viewer.goTo(300);
  await expect(marked(page)).toHaveText('300');
  await expect(marked(page)).toBeInViewport({ ratio: 0.99 });
  expect(await rows(page).count()).toBeLessThan(20);
  expect(await viewer.told('pageFailed')).toEqual([]);
});

test('a click goes to the page, and so do the keys', async ({ page, viewer }) => {
  await viewer.read({ src: MIXED, sidePanelOpen: true });
  await row(page, 3).click();
  await expect.poll(() => pageOf(viewer)).toBe(3);
  await expect(row(page, 3)).toBeFocused();

  const last = (await viewer.get()).pageCount;
  await page.keyboard.press('End');
  await expect(row(page, last)).toBeFocused();
  await expect(row(page, last)).toBeInViewport({ ratio: 0.99 });
  // To look is not to go.
  expect(await pageOf(viewer)).toBe(3);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect.poll(() => pageOf(viewer)).toBe(last - 1);
  await expect(marked(page)).toBeFocused();
});

test('the rows turn with the viewer, and another document has its own', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, sidePanelOpen: true });
  const first = paperOf(row(page, 1));
  await expect.poll(() => drawingOf(first)).toMatchObject({ hasInk: true, isLandscape: false });
  await viewer.set({ rotation: 90 });
  await expect.poll(() => drawingOf(first)).toMatchObject({ hasInk: true, isLandscape: true });

  await row(page, 2).focus();
  await viewer.set({ src: MIXED, rotation: 0 });
  await expect(row(page, 1)).not.toHaveAttribute('aria-setsize', '3');
  await expect(marked(page)).toHaveText('1');
  await expect(marked(page)).toBeFocused();
  await viewer.set({ src: null });
  await expect(rows(page)).toHaveCount(0);
  await expect(list(page)).toBeFocused();
});

test('the tabs change with the keys, and with the app', async ({ page, viewer }) => {
  await viewer.read({ src: OUTLINE, sidePanelOpen: true });
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  await expect(tab('Pages')).toHaveAttribute('aria-selected', 'true');
  // Nothing of the outline is read for a tab that nobody has seen.
  expect((await viewer.get()).outline.status).toBe('idle');
  await tab('Pages').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Outline')).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Outline' })).toBeVisible();
  await expect(page.getByRole('tree')).toBeVisible();
  await expect(list(page)).toBeHidden();
  expect((await viewer.get()).tab).toBe('outline');

  await viewer.set({ tab: 'thumbnails' });
  await expect(row(page, 1)).toBeVisible();
  await expect.poll(() => drawingOf(paperOf(row(page, 1)))).not.toBeNull();

  await viewer.set({ tabs: ['outline'] });
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('tree')).toBeVisible();
  await expect(list(page)).toHaveCount(0);
});

test('the mark is seen also with the colours of the system', async ({
  browserName,
  page,
  viewer,
}) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await viewer.read({ src: SMALL, sidePanelOpen: true });
  const edge = (number: number) =>
    row(page, number)
      .locator('.wj-pdf-thumbnails-paper')
      .evaluate((paper: HTMLElement) => {
        const { outlineColor, outlineWidth } = getComputedStyle(paper);
        paper.style.color = 'Highlight';
        return { width: outlineWidth, isSystem: outlineColor === getComputedStyle(paper).color };
      });
  await expect(marked(page)).toHaveText('1');
  expect(await edge(1)).toEqual({ width: '2px', isSystem: true });
  expect(await edge(2)).toEqual({ width: '1px', isSystem: false });
});
