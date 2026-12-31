import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { LINKS, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const bar = (page: Page) => page.getByRole('group', { name: 'PDF toolbar' });
const scrolled = (page: Page) =>
  page.locator('.wj-pdf-scroller').evaluate(({ scrollTop }) => scrollTop);

/** The reader scrolls a bit, then follows a link to page 30. Returns where it was. */
async function follow(page: Page, viewer: ViewerPage): Promise<number> {
  await page.locator('.wj-pdf-scroller').evaluate((scroller) => (scroller.scrollTop = 90));
  await expect.poll(async () => (await viewer.get()).place?.position).toBeGreaterThan(0.05);
  const from = await scrolled(page);
  expect((await viewer.get()).canGoBack).toBe(false);
  await viewer.areasOf('A named place').click();
  await expect.poll(async () => (await viewer.get()).page).toBe(30);
  await expect.poll(async () => (await viewer.get()).canGoBack).toBe(true);
  return from;
}

test('the app takes the reader back to where a link was', async ({ page, viewer }) => {
  await viewer.read({ src: LINKS, zoom: 1 });
  expect(await viewer.back()).toBe(false);
  const from = await follow(page, viewer);
  expect(await viewer.back()).toBe(true);
  await expect.poll(async () => Math.abs((await scrolled(page)) - from)).toBeLessThanOrEqual(1);
  expect((await viewer.get()).canGoBack).toBe(false);
});

test('a jump of the app is remembered only when it asks for it', async ({ viewer }) => {
  await viewer.read({ src: LINKS, zoom: 1 });
  await viewer.goTo(20);
  await expect.poll(async () => (await viewer.get()).page).toBe(20);
  expect((await viewer.get()).canGoBack).toBe(false);
  await viewer.goTo(35, 0.5, { remember: true });
  await expect.poll(async () => (await viewer.get()).page).toBe(35);
  expect(await viewer.back()).toBe(true);
  await expect.poll(async () => (await viewer.get()).page).toBe(20);
});

test('a place that the app keeps is the same after the page is loaded again', async ({
  viewer,
}) => {
  await viewer.read({ src: TEXT, zoom: 1 });
  await viewer.goTo(40, 0.3);
  await expect.poll(async () => (await viewer.get()).place?.page).toBe(40);
  const { place } = await viewer.get();
  expect(place!.position).toBeCloseTo(0.3, 2);
  await viewer.start();
  await viewer.read({ src: TEXT, zoom: 'page-width' });
  await viewer.goTo(place!.page, place!.position);
  await expect.poll(async () => (await viewer.get()).place?.page).toBe(40);
  expect((await viewer.get()).place!.position).toBeCloseTo(place!.position, 2);
  await expect.poll(async () => (await viewer.top())?.position).toBeCloseTo(0.3, 1);
});

test('the zoom of the reader can be the automatic one', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
  const list = bar(page).getByRole('combobox', { name: 'Zoom' });
  await list.selectOption('Automatic');
  expect((await viewer.get()).zoom).toBe('auto');
  // A narrow page is not made as wide as the window.
  await expect.poll(async () => (await viewer.get()).effectiveZoom).toBe(1.25);
  await page.setViewportSize({ width: 500, height: 700 });
  await expect.poll(async () => (await viewer.get()).effectiveZoom).toBeLessThan(1);
  await expect(list.locator('option:checked')).toHaveText('Automatic');
});

test('the way back is in the menu of the toolbar, for the keyboard too', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: LINKS, zoom: 1, toolbar: true });
  const more = bar(page).getByRole('button', { name: 'More commands' });
  const back = page.locator('.wj-pdf-toolbar-menu').getByRole('button', { name: 'Go back' });
  await more.click();
  await expect(back).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect(back).toBeHidden();
  const from = await follow(page, viewer);
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute('aria-disabled', 'false');
  const { violations } = await new AxeBuilder({ page }).include('.wj-pdf-toolbar-menu').analyze();
  expect(violations).toEqual([]);
  const isOnIt = () => back.evaluate((found) => found === document.activeElement);
  for (let i = 0; i < 10 && !(await isOnIt()); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => Math.abs((await scrolled(page)) - from)).toBeLessThanOrEqual(1);
  await expect(more).toBeFocused();
});

test('the app can take the way back out of the toolbar', async ({ page, viewer }) => {
  await viewer.start({ commands: { back: false } });
  await viewer.read({ src: LINKS, zoom: 1, toolbar: true });
  await bar(page).getByRole('button', { name: 'More commands' }).click();
  await expect(page.getByRole('button', { name: 'First page' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go back' })).toHaveCount(0);
});
