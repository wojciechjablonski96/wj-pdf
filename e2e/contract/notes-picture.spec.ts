import { expect, type Page } from '@playwright/test';

import { TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const button = (page: Page) =>
  page
    .getByRole('group', { name: 'PDF toolbar' })
    .getByRole('button', { name: 'Add a picture', exact: true });

async function read(viewer: ViewerPage): Promise<void> {
  await viewer.start({ commands: { notes: true } });
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
  await viewer.drawnWithText(1);
}

/** The bytes of a picture of this size, as this browser writes them. */
async function picture(page: Page, type: string, width: number, height: number): Promise<Buffer> {
  const address = await page.evaluate(
    ([type, width, height]) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#c2255c';
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL(type);
    },
    [type, width, height] as const,
  );
  return Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
}

/** What the reader does in the window of the system. */
async function choose(page: Page, name: string, buffer: Buffer): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await button(page).click();
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer });
}

test('a picture from a file, in the middle, moved by the keys and undone', async ({
  page,
  viewer,
}) => {
  await read(viewer);
  await choose(page, 'flag.png', await picture(page, 'image/png', 120, 60));
  const note = viewer.note('Picture');
  await expect(note).toHaveCount(1);
  const before = (await note.boundingBox())!;
  /** Not a number while the note is drawn again: the old drawing has just left. */
  const left = async () => (await note.boundingBox())?.x ?? Number.NaN;
  expect(before.width / before.height).toBeCloseTo(2, 1);
  const seen = (await page.locator('.wj-pdf-scroller').boundingBox())!;
  expect(Math.abs(before.y + before.height / 2 - seen.y - seen.height / 2)).toBeLessThan(25);

  await expect(page.locator('.wj-pdf-note-frame')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(left).toBeGreaterThan(before.x + 0.5);
  await page.keyboard.press('Control+z');
  await expect.poll(left).toBeCloseTo(before.x, 0);
  await page.keyboard.press('Control+z');
  await expect(note).toHaveCount(0);
});

test('a large photo is made smaller, in this browser too', async ({ page, viewer }) => {
  await read(viewer);
  await choose(page, 'photo.jpg', await picture(page, 'image/jpeg', 3000, 1500));
  const note = viewer.note('Picture');
  await expect(note).toHaveCount(1);
  const size = await page.locator('.wj-pdf-notes image').evaluate(async (drawn) => {
    const shown = new Image();
    shown.src = drawn.getAttribute('href')!;
    await shown.decode();
    return [shown.naturalWidth, shown.naturalHeight];
  });
  expect(size).toEqual([2000, 1000]);
});

test('what is no picture: the reader is told', async ({ page, viewer }) => {
  await read(viewer);
  await choose(page, 'flag.png', Buffer.from('words'));
  const failure = page.locator('.wj-pdf-toolbar-failure');
  await expect(failure).toBeVisible();
  await expect(failure).toContainText('The picture was not added.');
  await expect(page.getByRole('status').filter({ hasText: 'was not added' })).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(failure).toBeHidden();
  await expect(viewer.note('Picture')).toHaveCount(0);
});
