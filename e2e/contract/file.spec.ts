import { readFile } from 'node:fs/promises';

import { expect, type Locator, type Page } from '@playwright/test';

import { FILE } from '../fixtures/file-source.mjs';
import { FILED, SMALL, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

/** What is drawn in the middle of each square. */
type Squares = readonly string[];

const COLOURS: Readonly<Record<string, string>> = {
  '255,0,0': 'red',
  '0,128,0': 'green',
  '0,0,255': 'blue',
  '255,255,255': 'white',
};
const AS_IN_FILE = ['red', 'green', 'white'];
const WITHOUT_RED = ['white', 'green', 'white'];

/** Those of a canvas, or of a picture, in the page. */
async function squaresOf(drawing: Locator): Promise<Squares> {
  const pixels = await drawing.evaluate((element, count) => {
    const image = element as HTMLCanvasElement | HTMLImageElement;
    const { width, height } =
      image instanceof HTMLImageElement
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : image;
    // Not drawn yet, or given back to the memory.
    if (!width || !height) return [];
    const context = new OffscreenCanvas(width, height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return Array.from({ length: count }, (_, index) => {
      const x = Math.floor(((index + 0.5) * width) / count);
      const { data } = context.getImageData(x, Math.floor(height / 2), 1, 1);
      return Array.from(data.slice(0, 3)).join(',');
    });
  }, FILE.layers.length);
  return pixels.map((pixel) => COLOURS[pixel] ?? pixel);
}

const sheet = (page: Page) => page.locator('.wj-pdf-viewer canvas').first();
const paper = (page: Page) => page.locator('.column canvas').first();
const panel = (page: Page, name: string) => page.getByRole('tabpanel', { name });

async function layerIds(viewer: ViewerPage): Promise<readonly string[]> {
  await expect.poll(async () => (await viewer.get()).fileLayers).not.toBeNull();
  return (await viewer.get()).fileLayers!.map(({ id }) => id);
}

const visible = async (viewer: ViewerPage) =>
  (await viewer.get()).fileLayers?.map((layer) => layer.visible);

test('the app reads the attachments, and gives them to the reader', async ({ page, viewer }) => {
  await viewer.read({ src: FILED });
  await expect.poll(async () => (await viewer.get()).attachments?.length).toBe(2);
  const attachments = (await viewer.get()).attachments!;
  // The file asks for a place in other folders, and hides the end of a name.
  expect(attachments).toMatchObject(
    FILE.attachments.map(({ name, description = null }) => ({ name, description })),
  );
  const [notes, table] = attachments;
  expect(await viewer.getAttachment(notes.id)).toBe(FILE.attachments[0].text);
  expect(await viewer.getAttachment('another')).toBeNull();

  for (const [id, asked, expected] of [
    [notes.id, undefined, FILE.attachments[0]],
    [table.id, 'Mine.csv', { ...FILE.attachments[1], name: 'Mine.csv' }],
  ] as const) {
    const event = page.waitForEvent('download');
    expect(await viewer.downloadAttachment(id, asked)).toBe(true);
    const download = await event;
    expect(download.suggestedFilename()).toBe(expected.name);
    expect(await readFile(await download.path(), 'utf8')).toBe(expected.text);
  }

  await viewer.set({ src: SMALL });
  await expect.poll(async () => (await viewer.get()).attachments).toEqual([]);
});

for (const renderWorker of [true, false]) {
  test.describe(renderWorker ? 'with the render worker' : 'without the render worker', () => {
    test.beforeEach(({ viewer }) => viewer.start({ renderWorker }));

    test('a layer that is hidden leaves the page, the thumbnail and the paper', async ({
      page,
      viewer,
    }) => {
      await viewer.read({ src: FILED, thumbnails: 1 });
      const [red] = await layerIds(viewer);
      expect(await visible(viewer)).toEqual([true, true, false]);
      for (const drawing of [sheet(page), paper(page)]) {
        await expect.poll(() => squaresOf(drawing)).toEqual(AS_IN_FILE);
      }

      await viewer.setFileLayer(red, false);
      expect(await visible(viewer)).toEqual([false, true, false]);
      for (const drawing of [sheet(page), paper(page)]) {
        await expect.poll(() => squaresOf(drawing)).toEqual(WITHOUT_RED);
      }
      await page.evaluate(() => {
        window.print = () => {
          const image = document.querySelector('html > .wj-pdf-print img')!;
          document.body.append(Object.assign(image.cloneNode(), { id: 'printed' }));
        };
      });
      expect(await viewer.print()).toBe(true);
      await expect.poll(() => squaresOf(page.locator('#printed'))).toEqual(WITHOUT_RED);

      await viewer.resetFileLayers();
      await expect.poll(() => squaresOf(sheet(page))).toEqual(AS_IN_FILE);
    });

    test('the choices of the app are there from the first drawing', async ({ page, viewer }) => {
      await viewer.read({ src: FILED });
      const [red] = await layerIds(viewer);
      await viewer.set({ src: SMALL });
      await expect.poll(() => visible(viewer)).toEqual([]);

      // Red is only in the layer: it is looked for at each frame.
      const seen = await page.evaluateHandle(() => {
        const found = { frames: 0, red: 0 };
        const look = () => {
          for (const canvas of document.querySelectorAll('canvas')) {
            if (!canvas.width || !canvas.height) continue;
            const context = new OffscreenCanvas(1, 1).getContext('2d')!;
            const [x, y] = [canvas.width / 6, canvas.height / 2];
            context.drawImage(canvas, x, y, 1, 1, 0, 0, 1, 1);
            const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
            found.frames++;
            if (r > 200 && g < 50 && b < 50) found.red++;
          }
          requestAnimationFrame(look);
        };
        look();
        return found;
      });
      await viewer.set({ src: FILED, layersAtOpening: { [red]: false } });
      await expect.poll(() => visible(viewer)).toEqual([false, true, false]);
      await expect.poll(() => squaresOf(sheet(page))).toEqual(WITHOUT_RED);
      // A slow browser may not have had a frame with the drawing yet.
      const before = (await seen.jsonValue()).frames;
      await expect.poll(async () => (await seen.jsonValue()).frames).toBeGreaterThan(before);
      expect((await seen.jsonValue()).red).toBe(0);
    });
  });
}

test('the reader takes an attachment, and hides a layer, with the keyboard', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: FILED, tabs: ['attachments', 'fileLayers'], sidePanelOpen: true });
  const [first, second] = [
    page.getByRole('tab', { name: 'Attachments' }),
    page.getByRole('tab', { name: 'Layers of the document' }),
  ];
  await viewer.set({ tab: 'attachments' });
  const notes = panel(page, 'Attachments').getByRole('button', { name: 'notes.txt' });
  await expect(notes).toBeVisible();
  await notes.focus();
  const event = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await event).suggestedFilename()).toBe('notes.txt');
  await expect(notes).toBeFocused();

  await first.focus();
  await page.keyboard.press('ArrowRight');
  await expect(second).toBeFocused();
  await expect.poll(async () => (await viewer.get()).tab).toBe('fileLayers');
  const list = panel(page, 'Layers of the document').getByRole('list', { name: FILE.group });
  const box = list.getByRole('checkbox', { name: 'Red' });
  await expect(box).toBeChecked();
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).not.toBeChecked();
  await expect(box).toBeFocused();
  await expect.poll(() => squaresOf(sheet(page))).toEqual(WITHOUT_RED);
});
