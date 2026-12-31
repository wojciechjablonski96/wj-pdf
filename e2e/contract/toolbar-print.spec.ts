import { expect, type Page } from '@playwright/test';

import { giveManyPages, MANY } from './many-pages';
import { BROKEN, MIXED, SMALL } from './viewer-page';
import { test } from './viewer-test';

const bar = (page: Page) => page.getByRole('group', { name: 'PDF toolbar' });
const button = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Print' });
const inWindow = (page: Page, name: string) => dialog(page).getByRole('button', { name });

/** A headless browser has no print window: this counts how many times it was asked for. */
async function countWindows(page: Page): Promise<() => Promise<number>> {
  const count = await page.evaluateHandle(() => {
    const asked = { times: 0 };
    window.print = () => {
      asked.times++;
    };
    return asked;
  });
  return () => count.evaluate(({ times }) => times);
}

test('the reader prints from the toolbar, and from its menu', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true });
  const windows = await countWindows(page);
  await button(page, 'Print').click();
  await expect.poll(windows).toBe(1);
  await expect(dialog(page)).toBeHidden();
  await expect(bar(page)).toContainText('The pages are ready to print');
  expect(await viewer.told('printed')).toEqual([[1, 2, 3]]);
  // The reader is back from the window.
  await page.mouse.click(300, 400);
  await expect(button(page, 'Print')).toHaveAttribute('aria-disabled', 'false');

  await button(page, 'More commands').click();
  await page.locator('.wj-pdf-toolbar-menu').getByRole('button', { name: 'Print' }).click();
  await expect.poll(windows).toBe(2);
});

test('the reader sees how far it is, and stops it', async ({ page, viewer }) => {
  await viewer.read({ src: MIXED, toolbar: true });
  const windows = await countWindows(page);
  const print = button(page, 'Print');
  await print.focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toContainText(/Preparing page \d+ of 500/);
  await expect(inWindow(page, 'Cancel')).toBeFocused();
  // The rest goes on.
  await expect(dialog(page)).toContainText(/Preparing page \d{2} of 500/);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(print).toBeFocused();
  expect((await viewer.get()).printing).toBeNull();
  expect(await windows()).toBe(0);
  await expect(page.locator('.wj-pdf-print')).toHaveCount(0);

  // The one who went elsewhere is not called back.
  await print.click();
  await expect(inWindow(page, 'Cancel')).toBeFocused();
  const field = bar(page).getByRole('textbox', { name: 'Page' });
  await field.focus();
  await viewer.cancelPrint();
  await expect(dialog(page)).toBeHidden();
  await expect(field).toBeFocused();
  expect(await viewer.told('printFailed')).toEqual([]);
});

test('the key of the print is ours in the viewer and in the toolbar', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true });
  const windows = await countWindows(page);
  // What the browser would do by itself.
  const left = await page.evaluateHandle(() => {
    const seen = { times: 0 };
    window.addEventListener('keydown', (event) => {
      if (event.key === 'p' && !event.defaultPrevented) {
        seen.times++;
        event.preventDefault();
      }
    });
    return seen;
  });
  const leftToBrowser = () => left.evaluate(({ times }) => times);
  await page.locator('.wj-pdf-scroller').focus();
  await page.keyboard.press('ControlOrMeta+p');
  await expect.poll(windows).toBe(1);
  await button(page, 'Next page').focus();
  await expect(button(page, 'Print')).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('ControlOrMeta+p');
  await expect.poll(windows).toBe(2);
  expect(await leftToBrowser()).toBe(0);

  await viewer.set({ commands: { print: false } });
  await expect(button(page, 'Print')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+p');
  expect(await leftToBrowser()).toBe(1);
  expect(await windows()).toBe(2);
});

test('the reader is asked before many pages are prepared', async ({ page, viewer }) => {
  await giveManyPages(page);
  await viewer.read({ src: MANY, toolbar: true });
  await button(page, 'Print').click();
  await expect(dialog(page)).toContainText('Preparing 501 pages takes time');
  await expect(dialog(page)).toContainText('download the file');
  await expect(inWindow(page, 'Cancel')).toBeFocused();
  expect((await viewer.get()).printing).toBeNull();
  await inWindow(page, 'Print').click();
  await expect(dialog(page)).toContainText(/Preparing page \d+ of 501/);
  await inWindow(page, 'Cancel').click();
  await expect(dialog(page)).toBeHidden();
  // The app gives less to print: no question.
  const windows = await countWindows(page);
  await viewer.set({ printOptions: { pages: [1, 2] } });
  await button(page, 'Print').click();
  await expect.poll(windows).toBe(1);
});

test('the app is told when the print fails', async ({ page, viewer }) => {
  await viewer.read({ src: BROKEN, toolbar: true });
  const windows = await countWindows(page);
  await button(page, 'Print').click();
  await expect.poll(async () => (await viewer.told('printFailed')).length).toBe(1);
  await expect(dialog(page)).toBeHidden();
  expect(await windows()).toBe(0);
});

test('the window is whole also where there is little room', async ({ page, viewer }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await giveManyPages(page);
  await viewer.read({ src: MANY, toolbar: true });
  await button(page, 'More commands').click();
  await page.locator('.wj-pdf-toolbar-menu').getByRole('button', { name: 'Print' }).click();
  await expect(dialog(page)).toBeVisible();
  const { x, y, width, height } = (await dialog(page).boundingBox())!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(320);
  expect(y + height).toBeLessThanOrEqual(480);
  await page.keyboard.press('Escape');
  await expect(button(page, 'More commands')).toBeFocused();
});
