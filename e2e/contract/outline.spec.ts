import { expect, type Page } from '@playwright/test';

import { FIRST_ROWS } from '../fixtures/outline-source.mjs';
import { LINKS, OUTLINE, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const panel = (page: Page) => page.locator('.wj-pdf-outline');
const rows = (page: Page) => page.getByRole('tree', { name: 'Outline' }).getByRole('treeitem');
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true });
const marked = (page: Page) => page.locator('.wj-pdf-outline-row[aria-current="location"]');
const arrow = (page: Page, name: string) => row(page, name).locator('.wj-pdf-outline-arrow');

async function read(page: Page, viewer: ViewerPage): Promise<void> {
  await viewer.read({ src: OUTLINE, zoom: 1, sidePanelOpen: true, tab: 'outline' });
  await expect(rows(page)).toHaveText(FIRST_ROWS);
  await expect(marked(page)).toHaveText('Chapter 1');
}

/** The page and the place at the top of the window. */
async function arrivedAt(viewer: ViewerPage, page: number, position: number): Promise<void> {
  await expect.poll(async () => (await viewer.get()).page).toBe(page);
  await expect
    .poll(async () => Math.abs(((await viewer.top())?.position ?? 9) - position))
    .toBeLessThan(0.02);
}

test('goes to the exact place of an entry, and marks it', async ({ page, viewer }) => {
  await read(page, viewer);
  await row(page, 'Section 1.1').click();
  await arrivedAt(viewer, 2, 0.5);
  await expect(marked(page)).toHaveText('Section 1.1');
  // The file asks for a zoom of 3.
  expect((await viewer.get()).zoom).toBe(1);

  await row(page, 'Section 1.2, turned').click();
  await arrivedAt(viewer, 5, 0.5);
  await row(page, 'The end').click();
  await expect.poll(async () => (await viewer.get()).page).toBe(40);
  await expect(marked(page)).toHaveText('The end');
});

test('an entry that goes nowhere leaves the reader there', async ({ context, page, viewer }) => {
  await read(page, viewer);
  await row(page, 'Section 1.1').click();
  await arrivedAt(viewer, 2, 0.5);
  for (const name of ['A script', 'A page too far']) {
    await expect(row(page, name).locator('a')).toHaveCount(0);
    await row(page, name).click();
  }
  // It has a branch: the click opens it.
  await row(page, 'Appendix').click();
  await expect(row(page, 'Table')).toBeVisible();
  await page.waitForTimeout(300);
  expect((await viewer.get()).page).toBe(2);
  expect(context.pages()).toHaveLength(1);
});

test('an address opens in a tab that knows nothing of the app', async ({
  context,
  page,
  viewer,
}) => {
  await context.route('https://links.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>The web</title>' }),
  );
  await read(page, viewer);
  const link = row(page, 'The web').locator('a');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const opens = [
    () => link.click(),
    async () => {
      await row(page, 'The web').focus();
      await page.keyboard.press('Enter');
    },
  ];
  for (const open of opens) {
    const opened = context.waitForEvent('page');
    await open();
    const tab = await opened;
    await tab.waitForURL('https://links.test/web');
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    await tab.close();
  }
  expect((await viewer.get()).page).toBe(1);
});

test('the keyboard alone goes through the tree', async ({ page, viewer }) => {
  await read(page, viewer);
  await row(page, 'Chapter 1').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 'Section 1.1')).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'Chapter 2')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 'Section 2.1')).toBeFocused();
  await page.keyboard.type('section 2.2');
  await expect(row(page, 'Section 2.2, lower')).toBeFocused();
  await page.keyboard.press('Enter');
  await arrivedAt(viewer, 12, 0.5);
  // To try another one, the reader does not have to come back.
  await expect(row(page, 'Section 2.2, lower')).toBeFocused();
  // Both begin on this page, and this is the one that was asked for.
  await expect(marked(page)).toHaveText('Section 2.2, lower');
  await page.keyboard.press('End');
  await expect(row(page, 'The end')).toBeFocused();
  expect(await row(page, 'The end').evaluate((all) => getComputedStyle(all).outlineStyle)).toBe(
    'solid',
  );
});

test('the mark follows the scroll, also in a closed branch', async ({ page, viewer }) => {
  await read(page, viewer);
  await page.locator('.wj-pdf-scroller').hover();
  await expect
    .poll(
      async () => {
        await page.mouse.wheel(0, 900);
        return (await viewer.get()).page;
      },
      // Each time is a turn of the wheel: one a second is too few on a slow machine.
      { intervals: [100], timeout: 15_000 },
    )
    .toBeGreaterThan(5);
  await expect(marked(page)).toHaveText('Section 1.2, turned');

  await viewer.goTo(12);
  await expect(marked(page)).toHaveText('Chapter 2');
  await expect.poll(async () => (await viewer.get()).outline.current).toBe('Section 2.1');
  await arrow(page, 'Chapter 2').click();
  await expect(marked(page)).toHaveText('Section 2.1');
  expect((await viewer.get()).page).toBe(12);
});

test('the panel scrolls to the mark, and the app does not', async ({ page, viewer }) => {
  await read(page, viewer);
  await page.addStyleTag({
    content: '.wj-pdf-outline { height: 90px } body { padding-block-end: 200vh }',
  });
  await viewer.goTo(40);
  await expect(marked(page)).toHaveText('The end');
  const isInside = async () => {
    const [outer, inner] = [await panel(page).boundingBox(), await marked(page).boundingBox()];
    return inner!.y >= outer!.y - 1 && inner!.y + inner!.height <= outer!.y + outer!.height + 1;
  };
  await expect.poll(isInside).toBe(true);
  const height = await page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight);
  expect(height).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);
});

test('another document has other rows, and the focus is not lost', async ({ page, viewer }) => {
  await read(page, viewer);
  await row(page, 'Chapter 2').focus();
  await viewer.set({ src: LINKS });
  await expect(panel(page).getByRole('status')).toHaveText('This document has no outline');
  await expect(rows(page)).toHaveCount(0);
  await expect(panel(page)).toBeFocused();
  await viewer.set({ src: OUTLINE });
  await expect(rows(page)).toHaveText(FIRST_ROWS);
  await expect(page.locator('.wj-pdf-outline-row:focus')).toHaveCount(1);
});

test('nothing is read until there is an outline to show', async ({ page, viewer }) => {
  await viewer.read({ src: OUTLINE });
  await page.waitForTimeout(300);
  expect((await viewer.get()).outline.status).toBe('idle');
  await viewer.set({ sidePanelOpen: true, tab: 'outline' });
  await expect(rows(page)).toHaveText(FIRST_ROWS);
  expect((await viewer.get()).outline.status).toBe('ready');
});

test('the mark is seen also with the colours of the system', async ({
  browserName,
  page,
  viewer,
}) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await read(page, viewer);
  const border = (name: string) =>
    row(page, name).evaluate((found) => getComputedStyle(found).borderBlockEndStyle);
  expect(await border('Chapter 1')).toBe('solid');
  expect(await border('Chapter 2')).toBe('none');
});
