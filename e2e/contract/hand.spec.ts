import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { LINKS, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const scrolled = (page: Page) =>
  page.locator('.wj-pdf-scroller').evaluate(({ scrollTop }) => scrollTop);
const selected = (page: Page) => page.evaluate(() => String(getSelection()));

/** From the title of the first page, up. */
async function dragUp({ page, titleBox }: { page: Page; titleBox: ViewerPage['titleBox'] }) {
  const { x, y, width, height } = await titleBox(1);
  const [left, top] = [Math.round(x + width / 2), Math.round(y + height / 2)];
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move(left, top - 30, { steps: 3 });
  await page.mouse.move(left, top - 60, { steps: 3 });
  await page.mouse.up();
}

test('the hand moves the document, and selects nothing', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1, pointerTool: 'hand' });
  await viewer.drawnWithText(1);
  const titleBox = viewer.titleBox.bind(viewer);
  await dragUp({ page, titleBox });
  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
  expect(await scrolled(page)).toBeLessThan(70);
  expect(await selected(page)).toBe('');
});

test('a drag that begins on a link does not open it, and a click does', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: LINKS, zoom: 1, pointerTool: 'hand' });
  const link = viewer.areasOf('A named place');
  const { x, y, width, height } = (await link.boundingBox())!;
  const [left, top] = [Math.round(x + width / 2), Math.round(y + height / 2)];
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move(left, top - 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => scrolled(page)).toBeGreaterThan(30);
  // It is still under the pointer, where it was pressed.
  expect((await link.boundingBox())!.y).toBeLessThan(y - 30);
  expect((await viewer.get()).page).toBe(1);
  await link.click();
  await expect.poll(async () => (await viewer.get()).page).toBe(30);
});

test('the pointer is a hand also over the text', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1 });
  await viewer.drawnWithText(1);
  const word = page.locator('.wj-pdf-text span').first();
  await expect(word).toHaveCSS('cursor', 'text');
  await viewer.set({ pointerTool: 'hand' });
  await expect(word).toHaveCSS('cursor', 'grab');
  const { x, y } = (await word.boundingBox())!;
  await page.mouse.move(Math.round(x + 20), Math.round(y + 10));
  await page.mouse.down();
  await page.mouse.move(Math.round(x + 20), Math.round(y - 20), { steps: 3 });
  await expect(word).toHaveCSS('cursor', 'grabbing');
  await page.mouse.up();
  await expect(word).toHaveCSS('cursor', 'grab');
});

test('the reader takes the hand from the menu, with the keyboard', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
  const more = page.getByRole('button', { name: 'More commands' });
  const menu = page.locator('.wj-pdf-toolbar-menu');
  const hand = menu.getByRole('button', { name: 'Hand tool' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(hand).toBeVisible();
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  await hand.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await viewer.get()).pointerTool).toBe('hand');
  await expect(menu).toBeHidden();
  await expect(page.locator('.wj-pdf-scroller')).toHaveClass(/wj-pdf-hand/);
  await more.click();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await viewer.set({ pointerTool: 'text' });
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  const { violations } = await new AxeBuilder({ page }).include('.wj-pdf-toolbar-menu').analyze();
  expect(violations).toEqual([]);
});

test('the app can take the hand away from the reader, and use it itself', async ({
  page,
  viewer,
}) => {
  const commands = { pointerTool: false };
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true, commands, pointerTool: 'hand' });
  await page.getByRole('button', { name: 'More commands' }).click();
  await expect(page.locator('.wj-pdf-toolbar-menu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hand tool' })).toHaveCount(0);
  await expect(page.locator('.wj-pdf-scroller')).toHaveClass(/wj-pdf-hand/);
});
