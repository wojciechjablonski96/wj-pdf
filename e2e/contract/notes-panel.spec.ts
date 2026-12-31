import { expect, type Locator, type Page } from '@playwright/test';

import { TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const panel = (page: Page) => page.locator('.wj-pdf-notes-panel');
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const names = (page: Page) => panel(page).getByRole('button', { name: /^Options of the layer/ });

async function read(page: Page, viewer: ViewerPage): Promise<void> {
  await viewer.read({ src: TEXT, zoom: 1, sidePanelOpen: true, tabs: ['notes'] });
  await viewer.drawnWithText(1);
  await expect(button(page, 'Add a layer')).toBeEnabled();
}

/** It waits for the focus before and after the name: the next key is for who has it. */
async function addLayer(page: Page, name: string): Promise<void> {
  await button(page, 'Add a layer').click();
  await expect(page.getByRole('textbox', { name: 'Name of the layer' })).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(button(page, `${name} 0`)).toBeFocused();
}

async function expectNear(menu: Locator, opener: Locator): Promise<void> {
  const [box, near] = [(await menu.boundingBox())!, (await opener.boundingBox())!];
  expect(Math.abs(box.y - near.y - near.height)).toBeLessThan(20);
}

test('the panel is only loaded by who opens it', async ({ page, viewer }) => {
  const scripts: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') scripts.push(response.text());
  });
  const isLoaded = async () =>
    // The texts are in the main code: this is in the template of the list.
    (await Promise.all(scripts)).some((code) => code.includes('wj-pdf-notes-targets'));
  await viewer.read({ src: TEXT, sidePanelOpen: true, tabs: ['thumbnails', 'notes'] });
  await viewer.drawnWithText(1);
  expect(scripts.length).toBeGreaterThan(0);
  expect(await isLoaded()).toBe(false);
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(button(page, 'Add a layer')).toBeEnabled();
  expect(await isLoaded()).toBe(true);
});

test('the layers of the reader, with the keys alone', async ({ page, viewer }) => {
  await read(page, viewer);
  await button(page, 'Add a layer').focus();
  await page.keyboard.press('Enter');
  const field = page.getByRole('textbox', { name: 'Name of the layer' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Mine');
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('button', { name: 'Mine 0', exact: true })).toBeFocused();

  await addLayer(page, 'Yours');
  await expect(names(page)).toHaveCount(2);

  // From the name to the menu: the last one in the row.
  await page.keyboard.press('End');
  await expect(button(page, 'Options of the layer, Yours')).toBeFocused();
  await page.keyboard.press('Enter');
  const menu = panel(page).getByRole('group', { name: 'Options of the layer' });
  await expect(menu.getByRole('button', { name: 'Rename' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button(page, 'Options of the layer, Yours')).toBeFocused();

  await page.keyboard.press('Enter');
  await menu.getByRole('button', { name: 'Move down' }).press('Enter');
  await expect(menu).toBeHidden();
  await expect(names(page).first()).toHaveAccessibleName('Options of the layer, Mine');
  await expect(button(page, 'Options of the layer, Yours')).toBeFocused();
});

test('a note: found, commented, moved, deleted and back', async ({ page, viewer }) => {
  await read(page, viewer);
  const note = { kind: 'text', page: 9, x: 100, y: 300, text: 'Look here' } as const;
  expect(await viewer.addNote(note)).not.toBeNull();
  await addLayer(page, 'Other');

  await button(page, 'Text note, Look here').click();
  const onPage = page.getByRole('img', { name: 'Text note, Look here' });
  await expect(onPage).toBeInViewport();
  await expect(page.locator('.wj-pdf-note-frame')).toBeFocused();
  await expect(panel(page).getByRole('row', { selected: true })).toHaveCount(1);

  const options = panel(page).getByRole('button', { name: /^Options of the note/ });
  await options.click();
  const menu = panel(page).getByRole('group', { name: 'Options of the note' });
  await expect(menu).toBeVisible();
  await expectNear(menu, options);
  await menu.getByRole('button', { name: 'Comment' }).click();
  await expect(page.getByRole('textbox', { name: 'Comment' })).toBeFocused();
  await page.keyboard.type('Really?');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Text note, Look here, Really?')).toBeVisible();

  await options.click();
  await menu.getByRole('button', { name: 'Other' }).click();
  await expect(panel(page).getByRole('button', { name: 'Other 1', exact: true })).toBeVisible();

  await options.click();
  await menu.getByRole('button', { name: 'Delete the note' }).click();
  await expect(panel(page).getByText('There are no notes')).toBeVisible();
  await expect(onPage).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(button(page, 'Text note, Look here, Really?')).toBeVisible();
});

test('a layer that is hidden takes its notes away from the pages', async ({ page, viewer }) => {
  await read(page, viewer);
  await viewer.addNote({ kind: 'text', page: 1, x: 100, y: 300, text: 'Look here' });
  const onPage = page.getByRole('img', { name: 'Text note, Look here' });
  await expect(onPage).toBeVisible();
  const eye = panel(page).getByRole('button', { name: /^Show the layer/ });
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await eye.click();
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await expect(onPage).toHaveCount(0);
  await expect(panel(page).getByText('There are no notes')).toBeVisible();
});
