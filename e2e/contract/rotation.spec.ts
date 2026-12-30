import { expect, type Locator, type Page } from '@playwright/test';

import { TARGETS } from '../fixtures/links-source.mjs';
import { textOfPage } from '../fixtures/text-source.mjs';
import { LINKS, ROTATED, TEXT } from './viewer-page';
import { test } from './viewer-test';

const same = (text: string) => text.normalize('NFKC').replaceAll('\r\n', '\n').trim();

const selected = (page: Page) => page.evaluate(() => String(getSelection()));

/**
 * The two ends of a line that the reader has turned, clockwise. The end is on a whole pixel, as in
 * `endOfLine`.
 */
async function endsOf(line: Locator, rotation: 0 | 90 | 180 | 270) {
  const { x, y, width, height } = (await line.boundingBox())!;
  const [middle, centre] = [x + width / 2, y + height / 2];
  return {
    0: { start: [x + 1, centre], end: [Math.floor(x + width), centre] },
    90: { start: [middle, y + 1], end: [middle, Math.floor(y + height)] },
    180: { start: [x + width - 1, centre], end: [Math.ceil(x), centre] },
    270: { start: [middle, y + height - 1], end: [middle, Math.ceil(y)] },
  }[rotation] as { start: [number, number]; end: [number, number] };
}

for (const rotation of [90, 180, 270] as const) {
  test.describe(`turned by ${rotation}`, () => {
    for (const zoom of [0.5, 1, 3]) {
      for (const [src, page] of [
        [TEXT, 3],
        [ROTATED, 1],
        [ROTATED, 2],
        [ROTATED, 3],
        [ROTATED, 4],
      ] as const) {
        test(`the text is over the letters: ${src}, page ${page}, zoom ${zoom}`, async ({
          viewer,
        }) => {
          await viewer.read({ src, page, zoom, rotation });
          await viewer.drawnWithText(page);
          const ink = await viewer.inkUnderText(page);
          expect(ink.dark).toBeGreaterThan(1000);
          expect(ink.inside).toBeGreaterThanOrEqual(0.99);
          expect(ink.covered).toBeLessThan(0.3);
          expect(ink.insideWhenMoved).toBeLessThan(0.9);
        });
      }
    }

    test('the title is in its corner, and the reader sees it', async ({ page, viewer }) => {
      await viewer.read({ src: TEXT, zoom: 'page-fit', rotation });
      await viewer.drawnWithText(1);
      const sheet = (await page.locator('.wj-pdf-page').first().boundingBox())!;
      const title = (await page.locator('.wj-pdf-text span').first().boundingBox())!;
      const across = (title.x + title.width / 2 - sheet.x) / sheet.width;
      const down = (title.y + title.height / 2 - sheet.y) / sheet.height;
      expect(across > 0.5).toBe(rotation !== 270);
      expect(down > 0.5).toBe(rotation !== 90);
      expect(title.height > title.width).toBe(rotation !== 180);
      const { darkest } = await viewer.selectTitle();
      expect(Math.max(...darkest)).toBeLessThan(100);
    });

    test('the reader selects a page with the mouse, and copies it', async ({ page, viewer }) => {
      await page.setViewportSize({ width: 1300, height: 1300 });
      await viewer.read({ src: TEXT, zoom: 'page-fit', rotation });
      await viewer.drawnWithText(1);
      const lines = page.locator('.wj-pdf-text').first().locator('span');
      const { start } = await endsOf(lines.first(), rotation);
      const { end } = await endsOf(lines.last(), rotation);
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(...end, { steps: 10 });
      await page.mouse.up();
      expect(same(await selected(page))).toBe(same(textOfPage(1)));
      await viewer.selectionTold();
      expect(same(await viewer.copied())).toBe(same(textOfPage(1)));
    });
  });
}

test.describe('a link shows its words', () => {
  // Small enough that those of the same page are out of it before the click.
  test.use({ viewport: { width: 1280, height: 400 } });

  for (const rotation of [0, 90, 180, 270] as const) {
    for (const [name, number] of [
      ['A named place', 30],
      ['A page and a place', 20],
      ['Lower in this page', 1],
      ['A rotated page', 5],
      ['A cut page', 6],
    ] as const) {
      // `FitH` says no place on a page turned by a quarter: the reader goes to its start.
      if (rotation % 180 && name === 'Lower in this page') continue;

      test(`${name}, turned by ${rotation}`, async ({ page, viewer }) => {
        await viewer.read({ src: LINKS, zoom: 1, rotation });
        // At 180 and 270 the links are lower than the window.
        await viewer.areasOf(name).scrollIntoViewIfNeeded();
        const words = page.getByText(TARGETS[name], { exact: true });
        await expect(words).not.toBeInViewport();
        await viewer.areasOf(name).click();
        await expect.poll(async () => (await viewer.get()).page).toBe(number);
        await expect(words).toBeInViewport({ ratio: 1 });
      });
    }
  }
});

test('a turn keeps the page, the place, the selection and the drawing', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: TEXT, zoom: 1 });
  await viewer.goTo(40, 0.37);
  await viewer.drawnWithText(40);
  const text = page.locator('.wj-pdf-text').filter({
    has: page.getByText('Page 40', { exact: true }),
  });
  await text
    .locator('span')
    .first()
    .evaluate((title) => getSelection()?.selectAllChildren(title));
  const canvas = page.locator('.wj-pdf-sheet').filter({ has: text }).locator('canvas');
  const drawing = await canvas.elementHandle();

  for (const rotation of [90, 180, 270, 0] as const) {
    await viewer.turn(rotation);
    await expect
      .poll(async () => Math.abs(((await viewer.top())?.position ?? 9) - 0.37))
      .toBeLessThan(0.01);
    expect((await viewer.get()).page).toBe(40);
    expect(await selected(page)).toBe('Page 40');
    expect(await canvas.evaluate((now, before) => now === before, drawing)).toBe(true);
  }
});
