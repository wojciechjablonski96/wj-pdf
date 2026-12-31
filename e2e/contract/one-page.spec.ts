import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { LINKS, SMALL, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const scroller = (page: Page) => page.locator('.wj-pdf-scroller');

/** The names of the pages that the reader can see. */
const seen = (page: Page) =>
  page
    .locator('.wj-pdf-page')
    .evaluateAll((sheets) =>
      sheets
        .filter((sheet) => getComputedStyle(sheet).visibility === 'visible')
        .map((sheet) => sheet.getAttribute('aria-label')),
    );

const expectSeen = (page: Page, ...names: string[]) => expect.poll(() => seen(page)).toEqual(names);

/** How far the window is from the start of the page, and from its end. */
const edges = (page: Page) =>
  scroller(page).evaluate(({ scrollTop, scrollHeight, clientHeight }) => ({
    start: Math.round(scrollTop),
    end: Math.round(scrollHeight - clientHeight - scrollTop),
  }));

/** A gesture of its own: the last one has ended. */
async function wheel(page: Page, down: number): Promise<void> {
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, down);
}

async function open(viewer: ViewerPage, zoom: 'page-fit' | number): Promise<void> {
  await viewer.read({ src: TEXT, scroll: 'page', zoom });
  await viewer.drawnWithText(1);
}

test('the reader turns the pages with the keys', async ({ page, viewer }) => {
  await open(viewer, 'page-fit');
  await expectSeen(page, 'Page 1 of 120');
  await scroller(page).focus();
  for (const [key, number] of [
    ['PageDown', 2],
    ['Space', 3],
    ['ArrowRight', 4],
    ['PageUp', 3],
    ['Shift+Space', 2],
    ['ArrowLeft', 1],
    ['End', 120],
    ['Home', 1],
  ] as const) {
    await page.keyboard.press(key);
    await expectSeen(page, `Page ${number} of 120`);
    await expect.poll(async () => (await viewer.get()).page).toBe(number);
  }
});

test('the keys go through a tall page, and then to the next', async ({ page, viewer }) => {
  await open(viewer, 2);
  await scroller(page).focus();
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await edges(page)).start).toBeGreaterThan(100);
  await expectSeen(page, 'Page 1 of 120');
  await scroller(page).evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect.poll(async () => (await viewer.get()).place!.position).toBeGreaterThan(0.5);
  expect((await viewer.get()).page).toBe(1);
  await page.keyboard.press('PageDown');
  await expectSeen(page, 'Page 2 of 120');
  expect((await edges(page)).start).toBeLessThanOrEqual(16);
  await scroller(page).evaluate((element) => element.scrollTo(0, 0));
  await expect.poll(async () => (await edges(page)).start).toBe(0);
  await page.keyboard.press('PageUp');
  await expectSeen(page, 'Page 1 of 120');
  expect((await edges(page)).end).toBeLessThanOrEqual(1);
});

test('the reader turns the pages with the wheel', async ({ page, viewer }) => {
  await open(viewer, 'page-fit');
  await scroller(page).hover();
  await wheel(page, 100);
  await expectSeen(page, 'Page 2 of 120');
  await wheel(page, 100);
  await expectSeen(page, 'Page 3 of 120');
  await wheel(page, -100);
  await expectSeen(page, 'Page 2 of 120');
});

test('the wheel goes through a tall page, and then to the next', async ({ page, viewer }) => {
  await open(viewer, 2);
  await scroller(page).hover();
  await wheel(page, 200);
  await expect.poll(async () => (await edges(page)).start).toBeGreaterThan(100);
  await expectSeen(page, 'Page 1 of 120');
  await wheel(page, 5000);
  await expect.poll(async () => (await edges(page)).end).toBeLessThanOrEqual(1);
  await expectSeen(page, 'Page 1 of 120');
  await wheel(page, 200);
  await expectSeen(page, 'Page 2 of 120');
  expect((await edges(page)).start).toBeLessThanOrEqual(16);
});

test('quick notches of the wheel go through a tall page, and turn it', async ({ page, viewer }) => {
  await open(viewer, 2);
  await scroller(page).hover();
  // The browser may put them all in one movement, that the page cannot stop any more.
  for (let i = 0; i < 40 && (await viewer.get()).page === 1; i++) {
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(80);
  }
  await expectSeen(page, 'Page 2 of 120');
});

test('a whole page has no scroll bars, also after a change of the window', async ({
  page,
  viewer,
}) => {
  await open(viewer, 'page-fit');
  for (const size of [
    { width: 1280, height: 720 },
    { width: 613, height: 431 },
    { width: 907, height: 533 },
  ]) {
    await page.setViewportSize(size);
    await expect
      .poll(() =>
        scroller(page).evaluate((element) => [
          element.scrollHeight - element.clientHeight,
          element.scrollWidth - element.clientWidth,
        ]),
      )
      .toEqual([0, 0]);
  }
});

test('a screen reader is told which pages there are after a turn', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, scroll: 'page', spread: 'even', zoom: 'page-fit' });
  const told = page.locator('.wj-pdf-spoken[role=status]').nth(1);
  await expect(told).toHaveText('');
  expect(await viewer.goToNext()).toBe(true);
  await expect(told).toHaveText('Pages 2 and 3 of 3');
  expect(await viewer.goToPrevious()).toBe(true);
  await expect(told).toHaveText('Page 1 of 3');
  const { violations } = await new AxeBuilder({ page }).include('.wj-pdf-scroller').analyze();
  expect(violations).toEqual([]);
});

test('Tab goes only to the links of the page that is seen', async ({ page, viewer }) => {
  await viewer.read({ src: LINKS, scroll: 'page', zoom: 'page-fit' });
  await expect(viewer.areasOf('A named place').first()).toBeVisible();
  const links = await page.locator('.wj-pdf-links > a:visible').count();
  await scroller(page).focus();
  const pages = new Set<string | null>();
  for (let i = 0; i < links; i++) {
    await page.keyboard.press('Tab');
    pages.add(
      await page.evaluate(
        () => document.activeElement?.closest('.wj-pdf-page')?.getAttribute('aria-label') ?? null,
      ),
    );
  }
  expect([...pages]).toEqual([(await seen(page))[0]]);
});

test('the reader chooses it in the toolbar', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 'page-fit', toolbar: true });
  await page.getByRole('button', { name: 'More commands' }).click();
  const scroll = page.locator('.wj-pdf-toolbar-menu').getByRole('combobox', { name: 'Scroll' });
  await scroll.selectOption('One page at a time');
  await expect.poll(async () => (await viewer.get()).scroll).toBe('page');
  await expectSeen(page, 'Page 1 of 120');
});
