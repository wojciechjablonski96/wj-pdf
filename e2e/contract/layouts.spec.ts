import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import type { HostInputs } from './host-api';
import { LINKS, MIXED, OUTLINE, SEARCH, SMALL, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const LAYOUTS: readonly HostInputs[] = [
  { scroll: 'vertical', spread: 'none' },
  { scroll: 'vertical', spread: 'odd' },
  { scroll: 'vertical', spread: 'even' },
  { scroll: 'horizontal', spread: 'none' },
  { scroll: 'wrapped', spread: 'none' },
  { scroll: 'page', spread: 'none' },
  { scroll: 'page', spread: 'even' },
];

/** A page of the mixed document that is lower than those beside it. */
const LOW = 3;

const menu = (page: Page) => page.locator('.wj-pdf-toolbar-menu');
const list = (page: Page, name: string) => menu(page).getByRole('combobox', { name });
const openMenu = (page: Page) => page.getByRole('button', { name: 'More commands' }).click();

/** Where the pages that the reader sees are, by the number in their title. */
function boxes(page: Page): Promise<Record<string, { left: number; top: number; right: number }>> {
  return page.evaluate(() => {
    const window = document.querySelector('.wj-pdf-scroller')!.getBoundingClientRect();
    const seen = [...document.querySelectorAll('.wj-pdf-page')].flatMap((sheet) => {
      const { left, top, right, bottom } = sheet.getBoundingClientRect();
      const title = /^Page (\d+)/.exec(sheet.querySelector('.wj-pdf-text')?.textContent ?? '');
      const isSeen = bottom > window.top && top < window.bottom;
      return title && isSeen ? [[title[1], { left, top, right }]] : [];
    });
    return Object.fromEntries(seen);
  });
}

/** How many pages are in the first row that has one, also those that have no text yet. */
function inFirstRow(page: Page): Promise<number> {
  return page.locator('.wj-pdf-page').evaluateAll((sheets) => {
    const tops = sheets.map((sheet) => sheet.getBoundingClientRect().top);
    return tops.filter((top) => Math.abs(top - tops[0]) < 1).length;
  });
}

/** What has just changed is in the page after a few frames: before, the place is the one of before. */
async function expectPlace(page: Page, viewer: ViewerPage, position: number): Promise<void> {
  await page.evaluate(async () => {
    for (let frame = 0; frame < 5; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });
  const { place } = await viewer.get();
  expect(place?.page).toBe(40);
  expect(place!.position).toBeCloseTo(position, 2);
}

test('the app puts two pages side by side, and they touch', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 'page-width', spread: 'odd' });
  await viewer.drawnWithText(2);
  const { 1: first, 2: second } = await boxes(page);
  expect(second.left).toBeCloseTo(first.right, 0);
  expect(second.top).toBe(first.top);
  await viewer.set({ spread: 'even', page: 2 });
  await expect
    .poll(async () => {
      const { 2: left, 3: right } = await boxes(page);
      return left && right ? Math.abs(right.left - left.right) : Number.NaN;
    })
    .toBeLessThan(1);
  expect((await viewer.get()).page).toBe(2);
});

test('the grid has as many pages side by side as there is room for', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 0.25, scroll: 'wrapped' });
  await viewer.drawnWithText(4);
  const wide = await inFirstRow(page);
  expect(wide).toBeGreaterThan(3);
  await page.setViewportSize({ width: 500, height: 700 });
  await expect.poll(() => inFirstRow(page)).toBeLessThan(wide);
  expect(await inFirstRow(page)).toBeGreaterThan(1);
});

test('all the pages are in a row, that the wheel moves to the side', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 'page-fit', scroll: 'horizontal' });
  await viewer.drawnWithText(2);
  const { 1: first, 2: second } = await boxes(page);
  expect(second.top).toBeCloseTo(first.top, 0);
  expect(second.left - first.right).toBeCloseTo(16, 0);
  await page.mouse.move(640, 360);
  await expect
    .poll(
      async () => {
        await page.mouse.wheel(0, 400);
        return (await viewer.get()).page;
      },
      { intervals: [200] },
    )
    .toBeGreaterThan(3);
  // The end of the row is that of the last page.
  await viewer.goTo(120);
  await expect.poll(async () => (await viewer.get()).page).toBe(120);
  await expect
    .poll(async () => {
      const { 120: last } = await boxes(page);
      const edge = await page
        .locator('.wj-pdf-scroller')
        .evaluate((scroller) => scroller.getBoundingClientRect().left + scroller.clientWidth);
      return last ? Math.abs(edge - last.right - 16) : Number.NaN;
    })
    .toBeLessThan(2);
});

test('in a row a page lower than the others stays in the window', async ({ page, viewer }) => {
  await viewer.read({ src: MIXED, zoom: 1, scroll: 'horizontal' });
  await viewer.goTo(LOW);
  await expect.poll(async () => (await viewer.get()).page).toBe(LOW);
  const outside = () =>
    page.locator('.wj-pdf-page').evaluateAll((sheets) => {
      const window = sheets[0].closest('.wj-pdf-scroller')!.getBoundingClientRect();
      return sheets.filter((sheet) => {
        const { top, bottom } = sheet.getBoundingClientRect();
        return bottom <= window.top || top >= window.bottom;
      }).length;
    });
  // As far down as the highest page goes.
  const down = () =>
    page.locator('.wj-pdf-scroller').evaluate((scroller) => {
      scroller.scrollTop = 1e6;
      return scroller.scrollTop;
    });
  await expect.poll(down).toBeGreaterThan(850);
  await expect.poll(async () => LOW in (await boxes(page))).toBe(true);
  expect(await outside()).toBe(0);
});

test('the reader stays in the same place in every layout', async ({ page, viewer }) => {
  test.slow();
  await viewer.read({ src: MIXED, zoom: 1 });
  await viewer.goTo(40, 0.5);
  await expectPlace(page, viewer, 0.5);
  for (const layout of LAYOUTS) {
    await viewer.set({ ...layout, zoom: 1 });
    await expectPlace(page, viewer, 0.5);
    await viewer.set({ zoom: 0.4 });
    await expectPlace(page, viewer, 0.5);
    await page.setViewportSize({ width: 900, height: 700 });
    await expectPlace(page, viewer, 0.5);
    await viewer.turn(90);
    await expectPlace(page, viewer, 0.5);
    await viewer.turn(0);
    await page.setViewportSize({ width: 1280, height: 720 });
    await expectPlace(page, viewer, 0.5);
  }
});

test('the page on the right stays the one that the app asked for', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1, spread: 'even', page: 3 });
  await viewer.drawnWithText(3);
  expect((await viewer.get()).page).toBe(3);
  await page.locator('.wj-pdf-scroller').evaluate((scroller) => (scroller.scrollTop += 100));
  await expect.poll(async () => (await viewer.get()).place!.position).toBeGreaterThan(0.05);
  expect((await viewer.get()).page).toBe(3);
});

test('of a pair wider than the window, the page that was asked for is seen', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: TEXT, zoom: 2, spread: 'even', page: 3 });
  const window = page.viewportSize()!.width;
  await expect.poll(async () => (await boxes(page))[3]?.left).toBeLessThan(window / 2);
  expect((await viewer.get()).page).toBe(3);
});

test('the app goes from a pair to the next, and knows where it ends', async ({ viewer }) => {
  await viewer.read({ src: SMALL, zoom: 'page-fit', spread: 'even' });
  expect(await viewer.get()).toMatchObject({ page: 1, hasPrevious: false, hasNext: true });
  expect(await viewer.goToPrevious()).toBe(false);
  expect(await viewer.goToNext()).toBe(true);
  await expect.poll(async () => (await viewer.get()).page).toBe(2);
  expect(await viewer.get()).toMatchObject({ hasPrevious: true, hasNext: false });
  expect(await viewer.goToNext()).toBe(false);
  expect(await viewer.goToPrevious()).toBe(true);
  await expect.poll(async () => (await viewer.get()).page).toBe(1);
});

test('the reader chooses in the toolbar, and the app knows it', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 0.5, toolbar: true });
  await openMenu(page);
  await list(page, 'Pages side by side').selectOption('Odd on the left');
  await expect.poll(async () => (await viewer.get()).spread).toBe('odd');
  await list(page, 'Scroll').selectOption('Grid');
  await expect.poll(async () => (await viewer.get()).scroll).toBe('wrapped');
  await expect(list(page, 'Pages side by side')).toBeDisabled();
  // What the reader chose is kept for when it counts again.
  expect((await viewer.get()).spread).toBe('odd');
  const { violations } = await new AxeBuilder({ page }).include('.wj-pdf-toolbar-menu').analyze();
  expect(violations).toEqual([]);
  await viewer.set({ scroll: 'vertical', spread: 'none' });
  await expect(list(page, 'Scroll').locator('option:checked')).toHaveText('Vertical');
  await expect(list(page, 'Pages side by side').locator('option:checked')).toHaveText('None');
});

test('the app can take the layouts out of the toolbar', async ({ page, viewer }) => {
  await viewer.start({ commands: { layout: false } });
  await viewer.read({ src: SMALL, toolbar: true, spread: 'odd' });
  await openMenu(page);
  await expect(menu(page).getByRole('button', { name: 'Last page' })).toBeVisible();
  await expect(menu(page).getByRole('combobox')).toHaveCount(0);
  // It limits the reader, never the app.
  expect((await viewer.get()).spread).toBe('odd');
});

for (const layout of LAYOUTS.slice(1)) {
  const name = `${layout.scroll} ${layout.spread}`;

  test(`each hit is seen, also in a pair wider than the window: ${name}`, async ({ viewer }) => {
    await viewer.read({ src: SEARCH, zoom: 2, ...layout });
    const hits = await viewer.find({ query: 'needle' });
    expect(hits).toBeGreaterThan(3);
    // It waits until the hit is in the window, from the side too.
    for (let i = 1; i < hits; i++) {
      await viewer.nextHit();
    }
  });

  test(`a link and the outline go to their page: ${name}`, async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1, ...layout });
    await viewer.areasOf('A named place').click();
    await expect.poll(async () => (await viewer.get()).page).toBe(30);
    expect(await viewer.back()).toBe(true);
    await expect.poll(async () => (await viewer.get()).page).toBe(1);
    await viewer.read({
      src: OUTLINE,
      zoom: 1,
      ...layout,
      sidePanelOpen: true,
      tab: 'outline',
    });
    const entry = page.getByRole('tree').getByRole('treeitem').last();
    await entry.click();
    await expect.poll(async () => (await viewer.get()).page).toBeGreaterThan(1);
  });

  test(`the copy and the print are those of the document: ${name}`, async ({ page, viewer }) => {
    await page.evaluate(() => {
      window.print = () => {
        const images = document.querySelectorAll<HTMLImageElement>('.wj-pdf-print img');
        document.title = Array.from(images, (image) => image.naturalWidth).join();
      };
    });
    const results = async (inputs: HostInputs) => {
      await viewer.read({ src: TEXT, zoom: 0.5, ...inputs });
      await viewer.drawnWithText(1);
      const copies = await viewer.laterCopies();
      await viewer.selectAll();
      await viewer.selectionTold();
      await viewer.copied();
      await expect.poll(async () => (await copies()).length).toBe(1);
      await viewer.print({ pages: [1, 2, 3], resolution: 72 });
      return { copies: await copies(), sheets: await page.title() };
    };
    const expected = await results(LAYOUTS[0]);
    expect(expected.sheets.split(',')).toHaveLength(3);
    expect(await results(layout)).toEqual(expected);
  });
}
