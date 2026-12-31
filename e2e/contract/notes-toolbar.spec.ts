import { expect, type Locator, type Page } from '@playwright/test';

import { TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const bar = (page: Page) => page.getByRole('group', { name: 'PDF toolbar' });
const button = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
/** What a new note begins with, under the button of its tool. */
const look = (page: Page, tool: string) => page.getByRole('group', { name: tool, exact: true });
const field = (page: Page) => page.locator('.wj-pdf-note-field textarea');

async function read(viewer: ViewerPage): Promise<void> {
  await viewer.start({ commands: { notes: true } });
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
  await viewer.drawnWithText(1);
}

/** Below the title of page 1, where there is room. */
async function drawLine(page: Page, viewer: ViewerPage): Promise<void> {
  const { x, y } = await viewer.titleBox(1);
  await page.mouse.move(x, y + 60);
  await page.mouse.down();
  await page.mouse.move(x + 80, y + 60, { steps: 5 });
  await page.mouse.up();
}

async function expectUnder(box: Locator, opener: Locator): Promise<void> {
  const above = (await opener.boundingBox())!;
  const { x, y, width } = (await box.boundingBox())!;
  expect(y).toBeGreaterThanOrEqual(above.y + above.height);
  expect(y - above.y - above.height).toBeLessThan(20);
  expect(x).toBeLessThan(above.x + above.width);
  expect(x + width).toBeGreaterThan(above.x);
}

test('the pen: chosen, set, used at the first press on the page, undone and redone', async ({
  page,
  viewer,
}) => {
  await read(viewer);
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
  await button(page, 'Draw').click();
  await expect(button(page, 'Draw')).toHaveAttribute('aria-pressed', 'true');
  await expectUnder(look(page, 'Draw'), button(page, 'Draw'));
  await button(page, 'Blue').click();
  await page.getByRole('slider', { name: 'Thickness' }).fill('8');
  await expect(page.locator('.wj-pdf-scroller')).toHaveClass(/wj-pdf-drawing/);

  await drawLine(page, viewer);
  await expect(look(page, 'Draw')).toBeHidden();
  const note = viewer.note('Drawing');
  await expect(note).toHaveCount(1);
  const height = (await note.boundingBox())!.height;
  // 8 points are 10.7 pixels. Firefox measures a line as if its ends were square and turned: 15.1.
  expect(height).toBeGreaterThan(6);
  expect(height).toBeLessThan(16);

  await button(page, 'Undo').click();
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Undone' })).toBeAttached();
  await button(page, 'Redo').click();
  await expect(note).toHaveCount(1);
});

test('the text, with the keyboard alone', async ({ page, viewer }) => {
  await read(viewer);
  await button(page, 'Write').focus();
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('Hello');
  await page.keyboard.press('Escape');
  await expect(viewer.note('Text note, Hello')).toHaveCount(1);
  // The tool is still in use: the arrow opens what the next text begins with.
  await button(page, 'Write').focus();
  await expect(look(page, 'Write')).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(button(page, 'Black')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(button(page, 'Red')).toHaveAttribute('aria-pressed', 'true');
});

test('the highlighter marks the text that is already selected', async ({ page, viewer }) => {
  await read(viewer);
  const { x, y, width, height } = await viewer.titleBox(1);
  await page.mouse.move(x + 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width - 1, y + height / 2, { steps: 5 });
  await page.mouse.up();
  await button(page, 'Highlight').click();
  await expect(page.locator('.wj-pdf-notes [role="img"]')).toHaveCount(1);
  await expect(look(page, 'Highlight')).toBeVisible();
});

test('Escape closes the choices, and then puts down the tool', async ({ page, viewer }) => {
  await read(viewer);
  await button(page, 'Draw').click();
  await expect(look(page, 'Draw')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(look(page, 'Draw')).toBeHidden();
  await expect(button(page, 'Draw')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Draw').focus();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Draw')).toHaveAttribute('aria-pressed', 'false');
});

test('the keys of undo work in the toolbar', async ({ page, viewer }) => {
  await read(viewer);
  await viewer.addNote({ kind: 'text', page: 1, x: 60, y: 400, text: 'one' });
  const note = viewer.note('Text note, one');
  await expect(note).toHaveCount(1);
  await button(page, 'Zoom in').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(note).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(note).toHaveCount(1);
});

test('where it is narrow, the tools are in one menu', async ({ page, viewer }) => {
  await read(viewer);
  await page.addStyleTag({ content: '.wj-pdf-toolbar { width: 320px }' });
  await expect(button(page, 'Draw')).toBeHidden();
  await button(page, 'Notes').click();
  await button(page, 'Draw').click();
  await expect(page.getByRole('slider', { name: 'Thickness' })).toBeVisible();
  await expect(page.locator('.wj-pdf-scroller')).toHaveClass(/wj-pdf-drawing/);
  // On the page, beside what is open.
  const box = await viewer.titleBox(1);
  await page.mouse.move(box.x + 300, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 380, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(viewer.note('Drawing')).toHaveCount(1);
  await expect(button(page, 'Undo')).toBeHidden();
});

test('an app without these buttons does not download them', async ({ page, viewer }) => {
  const scripts: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') {
      scripts.push(response.text().catch(() => ''));
    }
  });
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
  await expect(button(page, 'Zoom in')).toBeVisible();
  await page.waitForLoadState('networkidle');
  // The start of a name that only these buttons have.
  const has = async () =>
    (await Promise.all(scripts)).some((script) => script.includes('wj-pdf-toolbar-notes-'));
  expect(await has()).toBe(false);
  await viewer.set({ commands: { notes: true } });
  await expect(button(page, 'Draw')).toBeVisible();
  await expect.poll(has).toBe(true);
});
