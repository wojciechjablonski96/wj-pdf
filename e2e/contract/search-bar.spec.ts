import { expect, type Page } from '@playwright/test';

import { SEARCH, TEXT } from './viewer-page';
import { test } from './viewer-test';

const bar = (page: Page) => page.locator('.wj-pdf-toolbar-search');
const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Find in the document' });
const opener = (page: Page) => page.getByRole('button', { name: 'Find', exact: true });
const found = (page: Page) => page.locator('.wj-pdf-toolbar-found');
const boxOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

test('the search works with the keyboard alone', async ({ page, viewer }) => {
  await viewer.read({ src: SEARCH, toolbar: true });
  await opener(page).focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toBeVisible();
  await expect(opener(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('port');
  await expect(found(page)).toHaveText('1 of 2');
  await expect.poll(async () => (await viewer.currentHit())?.isInside).toBe(true);
  await page.keyboard.press('Enter');
  await expect(found(page)).toHaveText('2 of 2');
  await page.keyboard.press('Shift+Enter');
  await expect(found(page)).toHaveText('1 of 2');
  await expect(bar(page).getByRole('status')).toHaveText(/^1 of 2, page \d+$/);

  // Writing it is not enough: the whole word is only one.
  const whole = bar(page).getByRole('button', { name: 'Whole words' });
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  await expect(whole).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(whole).toHaveAttribute('aria-pressed', 'true');
  await expect(found(page)).toHaveText('1 of 1');

  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();
  await expect.poll(() => viewer.marks('wj-pdf-current-hit')).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveValue('port');
  await expect.poll(() => viewer.marks('wj-pdf-hit')).toEqual(['port']);
  await page.keyboard.press('Shift+Tab');
  await expect(opener(page)).toBeFocused();
});

test('Esc closes the bar, and not the dialog around it', async ({ page, viewer }) => {
  await viewer.read({ src: SEARCH, toolbar: true });
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'inline-size: 900px; block-size: 600px';
    document.body.append(dialog);
    dialog.append(document.querySelector('host-root')!);
    dialog.showModal();
  });
  await viewer.openSearch();
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  expect(await page.locator('dialog').getAttribute('open')).not.toBeNull();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toBeHidden();
});

test('the app opens the bar, closes it, and writes in it', async ({ page, viewer }) => {
  await viewer.read({ src: SEARCH, toolbar: true, searchOpen: true });
  await expect(bar(page)).toBeVisible();
  await expect(field(page)).not.toBeFocused();
  await viewer.search({ query: 'port' });
  await expect(field(page)).toHaveValue('port');
  for (let i = 0; i < 2; i++) {
    await viewer.openSearch();
    await expect(field(page)).toBeFocused();
    expect((await viewer.get()).searchOpen).toBe(true);
  }
  // What is there is selected: the reader writes over it.
  await page.keyboard.type('cafe');
  await expect.poll(async () => (await viewer.get()).search.query).toBe('cafe');
  await viewer.set({ searchOpen: false });
  await expect(bar(page)).toBeHidden();
  expect((await viewer.get()).search.query).toBe('');
  await viewer.set({ searchOpen: true, commands: { search: false } });
  await expect(opener(page)).toHaveCount(0);
  await expect.poll(async () => (await viewer.get()).searchOpen).toBe(false);
});

for (const direction of ['ltr', 'rtl'] as const) {
  for (const isAtTheBottom of [false, true]) {
    const place = isAtTheBottom ? 'above the toolbar' : 'under the toolbar';
    test(`the bar opens ${place}, at its start, ${direction}`, async ({ page, viewer }) => {
      await viewer.read({ src: TEXT, zoom: 1, toolbar: true });
      const order = isAtTheBottom ? '.wj-pdf-toolbar { order: 1 }' : '';
      await page.addStyleTag({ content: `html { direction: ${direction} } ${order}` });
      const hasPlaces = await page.evaluate(() => CSS.supports('position-area', 'block-end'));
      test.skip(!hasPlaces, 'It opens in the middle of the window');
      // Wide enough for one line, which has no more than the height of a button.
      const pages = await boxOf(page, '.wj-pdf-scroller');
      await opener(page).click();
      expect(await boxOf(page, '.wj-pdf-scroller')).toEqual(pages);
      const [from, to] = [
        await boxOf(page, '.wj-pdf-toolbar'),
        await boxOf(page, '.wj-pdf-toolbar-search'),
      ];
      const start = direction === 'ltr' ? to.x - from.x : from.x + from.width - to.x - to.width;
      expect(Math.abs(start - 8)).toBeLessThan(1.5);
      const gap = isAtTheBottom ? from.y - to.y - to.height : to.y - from.y - from.height;
      expect(Math.abs(gap - 8)).toBeLessThan(1.5);
      expect(to.height).toBeLessThan(60);
    });
  }
}

test('in a narrow toolbar the bar has more lines, and all of it is inside', async ({
  page,
  viewer,
}) => {
  await viewer.start({ texts: 'it' });
  await viewer.read({ src: TEXT, zoom: 1, toolbar: true, searchOpen: true });
  await page.addStyleTag({ content: '.wj-pdf-toolbar { width: 320px }' });
  await expect.poll(async () => (await boxOf(page, '.wj-pdf-toolbar')).width).toBe(320);
  const isInWindow = await page.evaluate(() => CSS.supports('position-area', 'block-end'));
  const edges = await boxOf(page, '.wj-pdf-toolbar-search');
  if (isInWindow) expect(edges.width).toBeLessThanOrEqual(304);
  for (const part of await bar(page).locator('input, button').all()) {
    const { x, y, width, height } = (await part.boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(edges.x);
    expect(x + width).toBeLessThanOrEqual(edges.x + edges.width);
    expect(y + height).toBeLessThanOrEqual(edges.y + edges.height);
  }
});

test('the full screen has the bar that was open', async ({ page, viewer }) => {
  await viewer.read({ src: SEARCH, toolbar: true, fullscreen: true, searchOpen: true });
  const isAllowed = await page.evaluate(() => document.fullscreenEnabled === true);
  test.skip(!isAllowed, 'This browser has no full screen');
  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  // A click goes to what is over the others.
  await field(page).click();
  await page.keyboard.type('port');
  await expect(found(page)).toHaveText('1 of 2');
  await page.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(page.getByRole('button', { name: 'Full screen' })).toBeVisible();
  await expect(bar(page)).toBeVisible();
});
