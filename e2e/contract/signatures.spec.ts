import { expect, type Page } from '@playwright/test';

import { TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const opener = (page: Page) =>
  page
    .getByRole('group', { name: 'PDF toolbar' })
    .getByRole('button', { name: 'Add a signature', exact: true });
const windowOf = (page: Page) => page.getByRole('dialog', { name: 'Add a signature' });
const add = (page: Page) => windowOf(page).getByRole('button', { name: 'Add', exact: true });

async function open(page: Page, viewer: ViewerPage): Promise<void> {
  await viewer.start({ commands: { notes: true } });
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
  await viewer.drawnWithText(1);
  await opener(page).click();
  await expect(windowOf(page)).toBeVisible();
}

test('a signature is drawn, goes on the page, and is moved by the keys', async ({
  page,
  viewer,
}) => {
  await open(page, viewer);
  const pad = windowOf(page).getByRole('img', { name: /^Draw here/ });
  const { x, y } = (await pad.boundingBox())!;
  await page.mouse.move(x + 40, y + 40);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 80, { steps: 5 });
  await page.mouse.move(x + 200, y + 40, { steps: 5 });
  await page.mouse.up();
  await add(page).click();
  await expect(windowOf(page)).toHaveCount(0);

  const note = viewer.note('Picture, Signature');
  await expect(note).toHaveCount(1);
  const before = (await note.boundingBox())!;
  // 150 points, and the shape of the lines.
  expect(before.width).toBeCloseTo(200, -1);
  expect(before.width / before.height).toBeGreaterThan(3);
  await expect(viewer.selectedNote).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await note.boundingBox())?.x ?? Number.NaN)
    .toBeGreaterThan(before.x + 0.5);
});

test('a signature is typed with the keyboard alone, kept, used again and deleted', async ({
  page,
  viewer,
}) => {
  await open(page, viewer);
  await windowOf(page).getByRole('radio', { name: 'Draw' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(windowOf(page).getByRole('radio', { name: 'Type' })).toBeChecked();
  await windowOf(page).getByLabel('Your name').fill('Ada');
  await windowOf(page).getByLabel('Keep it in the list').press('Space');
  await windowOf(page).getByLabel('Your name').press('Enter');
  const notes = viewer.note('Picture, Ada');
  await expect(notes).toHaveCount(1);

  await opener(page).click();
  await windowOf(page).getByRole('button', { name: 'Ada', exact: true }).click();
  await expect(notes).toHaveCount(2);

  await opener(page).click();
  await windowOf(page).getByRole('button', { name: 'Delete Ada' }).click();
  await expect(windowOf(page).getByRole('list', { name: 'Kept signatures' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(windowOf(page)).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
  await expect(notes).toHaveCount(2);
});
