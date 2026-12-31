import { expect, type Page } from '@playwright/test';

import { textOfPage } from '../fixtures/text-source.mjs';
import { endOfLine, SMALL, TEXT } from './viewer-page';
import { test } from './viewer-test';

const same = (text: string) => text.normalize('NFKC').replaceAll('\r\n', '\n').trim();

const pages = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, position) => textOfPage(first + position));

/** Three lines of the left column of page 1, one after the other. */
const LINES = [
  'The quick brown fox jumps over the lazy',
  'dog, and the officer files an affidavit',
  'about it before the end of the day.',
];

const selected = (page: Page) => page.evaluate(() => String(getSelection()));

async function boxOf(page: Page, line: string) {
  return (await page.getByText(line, { exact: true }).first().boundingBox())!;
}

test.describe('copy', () => {
  test('a page, with a line for each line', async ({ page, viewer }) => {
    await page.setViewportSize({ width: 1000, height: 1300 });
    await viewer.read({ src: TEXT });
    await viewer.drawnWithText(1);
    const spans = page.locator('.wj-pdf-text').first().locator('span');
    const end = endOfLine((await spans.last().boundingBox())!);
    await viewer.clickTitle(1, 'start');
    await page.keyboard.down('Shift');
    await page.mouse.click(end.x, end.y);
    await page.keyboard.up('Shift');
    expect(same(await viewer.copied())).toBe(same(textOfPage(1)));
  });

  test('pages 2 to 6, wherever the reader goes', async ({ viewer }) => {
    await viewer.read({ src: TEXT, page: 2, zoom: 1 });
    await viewer.clickTitle(2, 'start');
    await viewer.goTo(6);
    await viewer.clickTitle(6, 'end', true);
    const text = same([...pages(2, 5), 'Page 6'].join('\n'));
    await expect.poll(async () => same(await viewer.copied())).toBe(text);
    for (const place of [100, 4]) {
      await viewer.goTo(place);
      await viewer.drawnWithText(place);
      expect(same(await viewer.copied())).toBe(text);
    }
  });

  test('50 pages from 2, when the reader goes to 80', async ({ viewer }) => {
    await viewer.read({ src: TEXT, page: 2, zoom: 1 });
    await viewer.clickTitle(2, 'start');
    await viewer.goTo(80);
    await viewer.clickTitle(80, 'end', true);
    const text = same(pages(2, 51).join('\n'));
    await expect.poll(async () => same(await viewer.copied()), { timeout: 15_000 }).toBe(text);
    // The far end leaves the page.
    await viewer.goTo(110);
    await viewer.drawnWithText(110);
    expect(same(await viewer.copied())).toBe(text);
  });

  test('50 pages from 80 back, when the reader goes to 2', async ({ viewer }) => {
    await viewer.read({ src: TEXT, page: 80, zoom: 1 });
    await viewer.clickTitle(80, 'end');
    await viewer.goTo(2);
    await viewer.clickTitle(2, 'start', true);
    const text = same([...pages(31, 79), 'Page 80'].join('\n'));
    await expect.poll(async () => same(await viewer.copied()), { timeout: 15_000 }).toBe(text);
    await viewer.goTo(110);
    await viewer.drawnWithText(110);
    expect(same(await viewer.copied())).toBe(text);
  });

  test('the pages of Ctrl+A stay after 100 pages of scroll', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, page: 5, zoom: 1 });
    await viewer.drawnWithText(5);
    await page.keyboard.press('ControlOrMeta+A');
    await viewer.selectionTold();
    expect(same(await viewer.copied())).toContain('Page 5');
    await viewer.goTo(105);
    await viewer.drawnWithText(105);
    expect(same(await viewer.copied())).toContain('Page 5');
  });

  test('nothing of the last document falls on the next one', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, page: 2, zoom: 1 });
    await viewer.clickTitle(2, 'start');
    await viewer.goTo(4);
    await viewer.clickTitle(4, 'end', true);
    await viewer.set({ src: SMALL });
    await expect.poll(async () => (await viewer.get()).pageCount).toBe(3);
    await expect(page.getByText('Page 1', { exact: true })).toBeAttached();
    expect(await viewer.copied()).toBe('');
  });
});

test.describe('the whole document', () => {
  const whole = same(pages(1, 120).join('\n'));

  test('is copied after Ctrl+A in the viewer, wherever the reader goes', async ({
    page,
    viewer,
  }) => {
    await viewer.read({ src: TEXT, page: 5, zoom: 1 });
    await viewer.drawnWithText(5);
    const copies = await viewer.laterCopies();
    await page.locator('.wj-pdf-scroller').focus();
    await page.keyboard.press('ControlOrMeta+A');
    await viewer.goTo(60);
    await viewer.drawnWithText(60);
    // It is not kept in the DOM, as the end of another selection would be.
    await expect(page.getByRole('region', { name: 'Page 5 of 120' })).toHaveCount(0);
    // At once, the pages that are there.
    const first = same(await viewer.copied());
    expect(first).toContain(same(textOfPage(60)));
    expect(first).not.toContain('Page 5\n');
    const status = page.locator('.wj-pdf-viewer [role=status]').first();
    await expect(status).toHaveText('Copied', { timeout: 30_000 });
    expect((await copies()).map(same)).toEqual([whole]);
  });

  test('is selected by the app too, and nothing of the app', async ({ page, viewer }) => {
    await viewer.read({ src: SMALL, zoom: 0.25, toolbar: true });
    await expect(page.getByText('Page 3', { exact: true })).toBeAttached();
    await viewer.selectAll();
    expect(same(await viewer.copied())).toBe('Page 1\nPage 2\nPage 3');
  });

  test('takes its place in the clipboard', async ({ browserName, context, page, viewer }) => {
    test.skip(browserName !== 'chromium', 'The others let no test read the clipboard');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await viewer.read({ src: TEXT, zoom: 1 });
    await viewer.drawnWithText(1);
    await viewer.selectAll();
    await page.keyboard.press('ControlOrMeta+C');
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    expect(same(await clipboard())).toMatch(/^Page 1\n/);
    await expect.poll(async () => same(await clipboard()), { timeout: 30_000 }).toBe(whole);
  });
});

test.describe('a drag', () => {
  for (const [name, isPastTheEnd] of [
    ['over the space between the lines', false],
    ['past the end of the lines', true],
  ] as const) {
    test(`${name} selects no more than its lines`, async ({ page, viewer }) => {
      await viewer.read({ src: TEXT, zoom: 1 });
      await viewer.drawnWithText(1);
      const first = await boxOf(page, LINES[0]);
      const last = await boxOf(page, LINES[2]);
      const x = isPastTheEnd ? first.x + first.width + 8 : first.x + 60;
      const middle = first.y + first.height / 2;
      await page.mouse.move(first.x + 1, middle);
      await page.mouse.down();
      await page.mouse.move(x, middle, { steps: 20 });
      expect(await selected(page)).not.toBe('');
      for (let y = middle; y < last.y + last.height; y += 3) {
        await page.mouse.move(x, y);
        expect(LINES.join('\n')).toContain(same(await selected(page)));
      }
      const end = endOfLine(last);
      await page.mouse.move(end.x, end.y, { steps: 20 });
      await page.mouse.up();
      expect(same(await selected(page))).toBe(LINES.join('\n'));
    });
  }

  for (const steps of [1, 3]) {
    test(`past the end of a line selects all of it, in ${steps} steps`, async ({
      page,
      viewer,
    }) => {
      await viewer.read({ src: TEXT, zoom: 1 });
      await viewer.drawnWithText(1);
      const line = await boxOf(page, LINES[0]);
      const middle = line.y + line.height / 2;
      await page.mouse.move(line.x + 1, middle);
      await page.mouse.down();
      // Little, as when a hand starts: the next one is already far.
      await page.mouse.move(line.x + 3, middle);
      await page.mouse.move(line.x + line.width + 12, middle, { steps });
      await page.mouse.up();
      expect(same(await selected(page))).toBe(LINES[0]);
    });
  }

  test('from outside the page selects up to the pointer', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, zoom: 1 });
    await viewer.drawnWithText(1);
    const first = await boxOf(page, LINES[0]);
    const last = await boxOf(page, LINES[2]);
    await page.mouse.move(20, first.y);
    await page.mouse.down();
    await page.mouse.move(first.x + 60, first.y + first.height / 2, { steps: 10 });
    await page.mouse.move(last.x + 60, last.y + last.height / 2, { steps: 10 });
    await page.mouse.up();
    const text = same(await selected(page));
    expect(text).toMatch(/^Page 1\n/);
    const line = text.split('\n').at(-1)!;
    expect(line.length).toBeGreaterThan(0);
    expect(LINES[2].startsWith(line)).toBe(true);
  });
});
