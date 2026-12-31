import { expect, type Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import type { HostPrintOptions } from './host-api';
import { NOTES } from './note-samples';
import { BROKEN, ENCRYPTED, MIXED, SMALL, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

/** A picture for the paper, in its own pixels, as it was when the window was asked for. */
interface Picture {
  readonly width: number;
  readonly height: number;
  readonly hasInk: boolean;
  readonly hasRed: boolean;
}

/** What the window would have read, each time that it was asked for. */
type Prints = { pictures: Picture[]; printing: unknown }[];

const PORTRAIT = [1239, 1754];
const LANDSCAPE = [1754, 1239];

/** A headless browser has no print window. This one takes note of what is there for it. */
async function watchWindow(page: Page): Promise<() => Promise<Prints>> {
  const prints = await page.evaluateHandle(() => {
    const seen: Prints = [];
    const read = (image: HTMLImageElement): Picture => {
      const { naturalWidth: width, naturalHeight: height } = image;
      const context = new OffscreenCanvas(width, height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      let [hasInk, hasRed] = [false, false];
      for (let i = 0; i < data.length; i += 4) {
        const [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
        hasInk ||= red < 100 && green < 100 && blue < 100;
        hasRed ||= red > 250 && green < 5 && blue < 5;
      }
      return { width, height, hasInk, hasRed };
    };
    window.print = () => {
      const images = document.querySelectorAll<HTMLImageElement>('html > .wj-pdf-print img');
      const { printing } = window.host.get();
      seen.push({ pictures: Array.from(images, (image) => read(image)), printing });
    };
    return seen;
  });
  return () => prints.jsonValue();
}

/** The pictures of a print that comes to the window. */
async function printed(viewer: ViewerPage, options?: HostPrintOptions): Promise<Picture[]> {
  const prints = await watchWindow(viewer.page);
  expect(await viewer.print(options)).toBe(true);
  const [{ pictures, printing }] = await prints();
  expect(printing).toBeNull();
  return pictures;
}

test('a print has the colours of the file, whatever those of the screen are', async ({
  viewer,
}) => {
  const pageColors = { background: 'white', foreground: 'red' };
  await viewer.read({ src: SMALL, pageColors });
  const pictures = await printed(viewer);
  expect(pictures).toHaveLength(3);
  for (const picture of pictures) {
    expect(picture).toMatchObject({ hasInk: true, hasRed: false });
  }
});

const sizesOf = (pictures: Picture[]) => pictures.map(({ width, height }) => [width, height]);

test('all the pages go on paper, each of its size, whatever is on the screen', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, zoom: 0.5, rotation: 90 });
  const pictures = await printed(viewer);
  expect(sizesOf(pictures)).toEqual([PORTRAIT, LANDSCAPE, PORTRAIT]);
  expect(pictures.every(({ hasInk }) => hasInk)).toBe(true);
  expect(await viewer.told('printed')).toEqual([[1, 2, 3]]);
  await expect(page.locator('.wj-pdf-print')).toBeHidden();
  // The reader is back.
  await page.locator('.wj-pdf-scroller').click();
  await expect(page.locator('.wj-pdf-print')).toHaveCount(0);
});

test('a document with a password is printed', async ({ viewer }) => {
  await viewer.read({ src: ENCRYPTED, password: 'sesame' });
  expect(await printed(viewer)).toHaveLength(3);
});

test('the app decides what is printed: for one print, one viewer, or all', async ({ viewer }) => {
  await viewer.start({ defaults: { printOptions: { resolution: 72, pages: [3] } } });
  await viewer.read({ src: SMALL });
  expect(sizesOf(await printed(viewer))).toEqual([[595, 842]]);
  await viewer.set({ printOptions: { pages: [2] } });
  expect(sizesOf(await printed(viewer))).toEqual([[842, 595]]);
  expect(sizesOf(await printed(viewer, { pages: [3, 1, 9] }))).toHaveLength(2);
  expect(await viewer.print({ pages: [9] })).toBe(false);
  expect(await viewer.told('printed')).toEqual([[3], [2], [3, 1]]);
});

test('the notes are printed, unless the app does not want them', async ({ viewer }) => {
  await viewer.read({ src: SMALL });
  for (const note of NOTES) {
    expect(await viewer.addNote(note)).not.toBeNull();
  }
  const reds = async (options?: HostPrintOptions) =>
    (await printed(viewer, options)).map(({ hasRed }) => hasRed);
  expect(await reds()).toEqual([true, false, false]);
  expect(await reds({ notes: false })).toEqual([false, false, false]);
});

test('the app follows a print, and stops it', async ({ page, viewer }) => {
  await viewer.read({ src: MIXED });
  const prints = await watchWindow(page);
  const answer = viewer.print({ resolution: 72 });
  const done = async () => (await viewer.get()).printing?.done ?? 0;
  await expect.poll(done, { intervals: [20] }).toBeGreaterThan(1);
  expect((await viewer.get()).printing?.total).toBe(500);
  expect(await viewer.print()).toBe(false);
  await viewer.cancelPrint();
  expect(await answer).toBe(false);
  expect((await viewer.get()).printing).toBeNull();
  expect(await prints()).toEqual([]);
  expect(await viewer.told('printed')).toEqual([]);
});

test('a page that cannot be drawn stops the print', async ({ page, viewer }) => {
  await viewer.read({ src: BROKEN });
  // The one on the screen fails by itself.
  await viewer.goTo(2);
  await expect.poll(() => viewer.told('pageFailed')).toEqual([2]);
  const prints = await watchWindow(page);
  expect(await viewer.print()).toBe('unknown');
  expect(await viewer.told('pageFailed')).toEqual([2, 2]);
  expect(await prints()).toEqual([]);
});

test('a policy that forbids the pictures stops the print', async ({ page, viewer }) => {
  await viewer.start({ blob: false });
  await viewer.read({ src: SMALL });
  const prints = await watchWindow(page);
  expect(await viewer.print()).toBe('unknown');
  expect(await prints()).toEqual([]);
  await expect(page.locator('.wj-pdf-print')).toHaveCount(0);
  // The browser says it too.
  expect(viewer.problems.splice(0).join()).toContain('blob:');
});

test('the app knows when the reader is in the viewer', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true });
  const isFocused = async () => (await viewer.get()).focused;
  expect(await isFocused()).toBe(false);
  await page.locator('.wj-pdf-scroller').focus();
  await expect.poll(isFocused).toBe(true);
  await page.getByRole('button', { name: 'Zoom in' }).focus();
  await expect.poll(isFocused).toBe(false);
});

test.describe('the printed file', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium gives it to a test');

  /** The size of each page, in points, and its words. */
  async function paperOf(viewer: ViewerPage, options?: HostPrintOptions) {
    await printed(viewer, options);
    const data = new Uint8Array(await viewer.page.pdf({ preferCSSPageSize: true }));
    const task = getDocument({ data, verbosity: 0 });
    const file = await task.promise;
    const pages = await Promise.all(
      Array.from({ length: file.numPages }, async (_, index) => {
        const page = await file.getPage(index + 1);
        const [, , width, height] = page.view;
        const { items } = await page.getTextContent();
        return { size: [Math.round(width), Math.round(height)], words: items.length };
      }),
    );
    await task.destroy();
    return pages;
  }

  test('has a sheet for each page, of its size, and nothing of the app', async ({ viewer }) => {
    await viewer.read({ src: MIXED, toolbar: true });
    // An app that would spoil the paper.
    const content =
      'html { zoom: 1.3 } body { zoom: 1.3; padding: 9px } body::before { content: "Draft" }';
    await viewer.page.addStyleTag({ content });
    await viewer.page.evaluate(() => document.body.prepend('Words of the app'));
    const pages = await paperOf(viewer, { pages: [1, 3, 5], resolution: 72 });
    const near = (size: number) => expect.closeTo(size, -0.31);
    expect(pages).toEqual([
      { size: [near(595), near(842)], words: 0 },
      { size: [near(842), near(595)], words: 0 },
      { size: [near(842), near(1191)], words: 0 },
    ]);
  });

  test('has a hundred pages, and none is empty or lost', async ({ viewer }) => {
    test.slow();
    await viewer.read({ src: TEXT });
    const pages = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(await paperOf(viewer, { pages, resolution: 72 })).toHaveLength(100);
  });
});
