import { expect, type Page } from '@playwright/test';

import { DETAILS } from '../fixtures/details-source.mjs';
import { DETAILED, SMALL } from './viewer-page';
import { test } from './viewer-test';

const bar = (page: Page) => page.getByRole('group', { name: 'PDF toolbar' });
const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Page', exact: true });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Document properties' });

test('the app reads what the file says of itself, without a toolbar', async ({ viewer }) => {
  await viewer.read({ src: DETAILED });
  await expect.poll(async () => (await viewer.get()).fileSignatures).not.toBeNull();
  const { properties, pageLabels, fileSignatures } = await viewer.get();
  expect(properties).toMatchObject({ ...DETAILS.properties, hasSignatures: true, isTagged: false });
  expect(pageLabels).toEqual(DETAILS.pageLabels);
  // Only the one that is there: nobody signed the other place.
  expect(fileSignatures).toEqual([expect.objectContaining(DETAILS.signature)]);
  expect(fileSignatures![0]).toMatchObject({ changedAfter: false });

  // Another document has nothing of the first one.
  await viewer.set({ src: SMALL });
  await expect.poll(async () => (await viewer.get()).pageLabels).toEqual([]);
  expect((await viewer.get()).properties).toMatchObject({ title: null, hasSignatures: false });
});

test('the reader goes to a page by its name', async ({ page, viewer }) => {
  await viewer.read({ src: DETAILED, zoom: 1, toolbar: true });
  await expect(field(page)).toHaveValue('i');
  await expect(bar(page)).toContainText('(1 of 4)');
  await field(page).click();
  await page.keyboard.type('a-2');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await viewer.get()).page).toBe(4);
  await expect(field(page)).toHaveValue('A-2');
  await expect(bar(page)).toContainText('(4 of 4)');
  await expect(page.getByRole('region', { name: 'Page A-2, 4 of 4' })).toBeVisible();
});

test('the reader opens the properties, reads the size of the page in use, and goes back', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: DETAILED, zoom: 1, toolbar: true });
  const menu = bar(page).getByRole('button', { name: 'More commands' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Document properties' }).click();
  await expect(dialog(page)).toContainText(DETAILS.properties.title);
  await expect(dialog(page)).toContainText('210 × 297 mm (A4)');
  await expect(dialog(page)).toContainText('Not verified by this viewer');
  await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeFocused();
  expect((await viewer.get()).propertiesOpen).toBe(true);
  await viewer.set({ rotation: 90 });
  await expect(dialog(page)).toContainText('297 × 210 mm (A4)');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(menu).toBeFocused();
  expect((await viewer.get()).propertiesOpen).toBe(false);
});

test('the app opens the properties by itself, also when the reader cannot', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: DETAILED, toolbar: true, commands: { properties: false } });
  await viewer.set({ propertiesOpen: true });
  await expect(dialog(page)).toContainText(DETAILS.properties.author);
  await viewer.set({ propertiesOpen: false });
  await expect(dialog(page)).toBeHidden();
});
