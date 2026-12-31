import { expect, type Locator } from '@playwright/test';

import { SMALL, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const NIGHT = { background: '#101828', foreground: '#e0d0b0' };
const PAPER = [16, 24, 40];
const INK = [224, 208, 176];

/** In the first page of small.pdf at a zoom of 1: inside the first letter, and where nothing is. */
const LETTER = { x: 60, y: 425, width: 3, height: 10 };
const BLANK = { x: 300, y: 100, width: 10, height: 10 };

type Area = typeof LETTER;

/** What the reader sees in a part of an element. */
async function seenIn(viewer: ViewerPage, element: Locator, area: Area): Promise<number[]> {
  const { x, y } = (await element.boundingBox())!;
  const clip = { ...area, x: Math.round(x + area.x), y: Math.round(y + area.y) };
  return [...(await viewer.coloursAt(clip)).paper];
}

/** Each browser rounds in its own way: Firefox is a unit away in the middle greys. */
async function expectColour(read: () => Promise<number[]>, colour: readonly number[]) {
  const distance = async () =>
    Math.max(...(await read()).map((part, i) => Math.abs(part - colour[i])));
  await expect.poll(distance).toBeLessThanOrEqual(2);
}

test('the page has the colours of the app, also after the address has changed', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, zoom: 1 });
  const first = page.locator('.wj-pdf-page').first();
  const letter = () => seenIn(viewer, first, LETTER);
  const blank = () => seenIn(viewer, first, BLANK);
  await expectColour(letter, [0, 0, 0]);
  await viewer.set({ pageColors: NIGHT });
  await expectColour(letter, INK);
  await expectColour(blank, PAPER);
  // As a router does: the address is not the one of `<base>` any more.
  await page.evaluate(() => history.pushState(null, '', '/some/route?of=the#app'));
  await viewer.set({ pageColors: { background: '#f4ecd8', foreground: '#433422' } });
  await expectColour(letter, [67, 52, 34]);
  await expectColour(blank, [244, 236, 216]);
  const width = (await first.boundingBox())!.width;
  await viewer.set({ zoom: 1.5 });
  await expect.poll(async () => (await first.boundingBox())!.width).toBeGreaterThan(width * 1.4);
  await expectColour(blank, [244, 236, 216]);
  await viewer.set({ pageColors: null });
  await expectColour(blank, [255, 255, 255]);
});

test('a thumbnail has them too', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, thumbnails: 1, pageColors: NIGHT });
  const paper = page.locator('.wj-pdf-thumbnail');
  await expect.poll(() => paper.locator('canvas').count()).toBe(1);
  const canvas = paper.locator('canvas');
  await expect.poll(() => canvas.evaluate((it: HTMLCanvasElement) => it.width)).toBeGreaterThan(0);
  const blank = () => seenIn(viewer, canvas, { x: 10, y: 5, width: 5, height: 5 });
  await expectColour(blank, PAPER);
  await viewer.set({ pageColors: null });
  await expectColour(blank, [255, 255, 255]);
});

test('the app says them once for all its viewers, and the words stay readable under a selection on a dark page', async ({
  viewer,
}) => {
  await viewer.start({ defaults: { pageColors: NIGHT } });
  await viewer.read({ src: TEXT, zoom: 1 });
  const { paper, darkest } = await viewer.selectTitle();
  // The paper gets lighter, and is still far from the letters.
  expect(paper[2]).toBeGreaterThan(PAPER[2] + 30);
  expect(Math.max(...paper)).toBeLessThan(140);
  expect(Math.max(...darkest)).toBeLessThanOrEqual(Math.max(...paper));
});
