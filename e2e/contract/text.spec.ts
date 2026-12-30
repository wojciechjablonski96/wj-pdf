import { expect, type Page } from '@playwright/test';

import { textOfPage } from '../fixtures/text-source.mjs';
import { endOfLine, ROTATED, TEXT } from './viewer-page';
import { test } from './viewer-test';

const same = (text: string) => text.normalize('NFKC').replaceAll('\r\n', '\n').trim();

/** The colours of a part of the window, as the reader sees them. */
async function coloursAt(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
) {
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const linear = (value: number) =>
      value <= 10 ? value / 3295 : ((value / 255 + 0.055) / 1.055) ** 2.4;
    const counts = new Map<string, number>();
    let darkest = 1;
    for (let i = 0; i < data.length; i += 4) {
      const [red, green, blue] = data.slice(i, i + 3);
      const key = `${red} ${green} ${blue}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      darkest = Math.min(
        darkest,
        0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue),
      );
    }
    const [paper] = [...counts].reduce((most, next) => (next[1] > most[1] ? next : most));
    const [red, green, blue] = paper.split(' ').map(Number);
    const light = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
    return { paper, contrast: (light + 0.05) / (darkest + 0.05) };
  }, png);
}

test('the text of a page is the one of the document', async ({ viewer }) => {
  await viewer.read({ src: TEXT, page: 57 });
  await expect.poll(async () => same(await viewer.textOf(57))).toBe(same(textOfPage(57)));
});

for (const zoom of [0.5, 1, 3]) {
  for (const [src, page] of [
    [TEXT, 3],
    [ROTATED, 1],
    [ROTATED, 2],
    [ROTATED, 3],
    [ROTATED, 4],
  ] as const) {
    test(`the text is over the letters: ${src}, page ${page}, zoom ${zoom}`, async ({ viewer }) => {
      await viewer.read({ src, page, zoom });
      await viewer.drawnWithText(page);
      const ink = await viewer.inkUnderText(page);
      expect(ink.dark).toBeGreaterThan(1000);
      expect(ink.inside).toBeGreaterThanOrEqual(0.99);
      // Boxes that are too large would pass, and be wrong.
      expect(ink.covered).toBeLessThan(0.3);
      expect(ink.insideWhenMoved).toBeLessThan(0.9);
    });
  }
}

test('the text stays over the letters after a zoom', async ({ viewer }) => {
  await viewer.read({ src: TEXT, page: 3 });
  await viewer.drawnWithText(3);
  await viewer.set({ zoom: 1.7 });
  await viewer.drawnWithText(3);
  expect((await viewer.inkUnderText(3)).inside).toBeGreaterThanOrEqual(0.99);
});

test('the reader selects a page with the mouse', async ({ page, viewer }) => {
  // The whole page is in the window.
  await page.setViewportSize({ width: 1000, height: 1300 });
  await viewer.read({ src: TEXT });
  await viewer.drawnWithText(1);
  const text = page.locator('.wj-pdf-text').first();
  const first = (await text.locator('span').first().boundingBox())!;
  const end = endOfLine((await text.locator('span').last().boundingBox())!);
  await page.mouse.move(first.x + 1, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();
  const selected = await page.evaluate(() => String(getSelection()));
  expect(same(selected)).toBe(same(textOfPage(1)));
});

test('the selected letters can be read', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT });
  await viewer.drawnWithText(1);
  const title = page.locator('.wj-pdf-text span').first();
  const box = (await title.boundingBox())!;
  const before = await coloursAt(page, box);
  expect(before.paper).toBe('255 255 255');
  await title.evaluate((element) => getSelection()?.selectAllChildren(element));
  // WebKit paints the selection some frames later.
  await expect.poll(async () => (await coloursAt(page, box)).paper).not.toBe(before.paper);
  const after = await coloursAt(page, box);
  // The least for text in WCAG 2.2.
  expect(after.contrast).toBeGreaterThanOrEqual(4.5);
});
