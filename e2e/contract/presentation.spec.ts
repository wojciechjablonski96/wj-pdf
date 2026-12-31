import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { LINKS, SMALL, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const more = (page: Page) => button(page, 'More commands');
const scroller = (page: Page) => page.locator('.wj-pdf-scroller');

/** What the browser has on the whole screen. */
const onScreen = (page: Page) => page.evaluate(() => document.fullscreenElement?.localName ?? null);

const expectPage = (viewer: ViewerPage, number: number) =>
  expect.poll(async () => (await viewer.get()).page).toBe(number);

const expectPresenting = (viewer: ViewerPage, isOn: boolean) =>
  expect.poll(async () => (await viewer.get()).presenting).toBe(isOn);

/** What the app saves of the reader. */
async function chosen(viewer: ViewerPage) {
  const { scroll, zoom, spread } = await viewer.get();
  return { scroll, zoom, spread };
}

/** As the reader does. Not each browser of the tests has the whole screen. */
async function present(page: Page, viewer: ViewerPage): Promise<void> {
  const { canPresent } = await viewer.get();
  test.skip(!canPresent, 'This browser has no whole screen');
  await more(page).click();
  await button(page, 'Present').click();
  await expectPresenting(viewer, true);
}

test('from the menu with the keys, and the space bar turns', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1.5, page: 12, toolbar: true });
  const before = await viewer.get();
  test.skip(!before.canPresent, 'This browser has no whole screen');
  await more(page).focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Present')).toBeVisible();
  await button(page, 'Present').focus();
  await page.keyboard.press('Enter');
  await expectPresenting(viewer, true);
  expect(await onScreen(page)).toBe('wj-pdf-viewer');
  await expect(scroller(page)).toBeFocused();
  for (const [key, number] of [
    ['Space', 13],
    ['ArrowDown', 14],
    ['ArrowUp', 13],
    ['PageDown', 14],
    ['End', 120],
  ] as const) {
    await page.keyboard.press(key);
    await expectPage(viewer, number);
  }
  await page.evaluate(() => document.exitFullscreen());
  await expectPresenting(viewer, false);
  await expect(more(page)).toBeFocused();
  await expect.poll(async () => (await viewer.get()).place).toEqual(before.place);
});

test('the page is as large as the screen, on black', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, page: 3, toolbar: true });
  await present(page, viewer);
  await viewer.drawnWithText(3);
  const sheet = page.getByRole('region', { name: 'Page 3 of 120' });
  const measure = async () => {
    const [box, window] = [(await sheet.boundingBox())!, (await scroller(page).boundingBox())!];
    return Math.abs(box.height - window.height) + Math.abs(box.y - window.y);
  };
  await expect.poll(measure).toBeLessThanOrEqual(1);
  const look = await scroller(page).evaluate((element: HTMLElement) => ({
    background: getComputedStyle(element).backgroundColor,
    border: getComputedStyle(element.parentElement!).borderTopWidth,
    bars: element.offsetWidth - element.clientWidth,
  }));
  expect(look).toEqual({ background: 'rgb(0, 0, 0)', border: '0px', bars: 0 });
});

test('what the reader has chosen does not change', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1.5, spread: 'odd', page: 5, toolbar: true });
  const before = await chosen(viewer);
  await present(page, viewer);
  expect(await chosen(viewer)).toEqual(before);
  const { effectiveZoom } = await viewer.get();
  await scroller(page).hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await page.waitForTimeout(300);
  expect(await chosen(viewer)).toEqual(before);
  expect((await viewer.get()).effectiveZoom).toBe(effectiveZoom);
  // Two pages at a time.
  expect(await viewer.goToNext()).toBe(true);
  await expectPage(viewer, 7);
  await viewer.stopPresenting();
  await expectPresenting(viewer, false);
  await expect.poll(() => onScreen(page)).toBeNull();
  expect(await chosen(viewer)).toEqual(before);
  expect(await viewer.told('zoomChanged')).toEqual([]);
  await expectPage(viewer, 5);
  await expect.poll(async () => (await viewer.get()).effectiveZoom).toBe(1.5);
});

test('a click goes on, and on a link it follows the link', async ({ page, viewer }) => {
  await viewer.read({ src: LINKS, toolbar: true });
  await present(page, viewer);
  const link = viewer.areasOf('A page and a place');
  await expect(link).toBeVisible();
  await link.click();
  await expectPage(viewer, 20);
  const { x, y, width, height } = (await scroller(page).boundingBox())!;
  await page.mouse.click(x + width - 20, y + height / 2);
  await expectPage(viewer, 21);
  // A link is a place to go back to, and a turn is not.
  expect(await viewer.back()).toBe(true);
  await expectPage(viewer, 1);
});

test('the buttons for who has no other way turn and end it', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true });
  await present(page, viewer);
  await scroller(page).focus();
  await page.keyboard.press('Shift+Tab');
  const end = button(page, 'End the presentation');
  await expect(end).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const next = page.locator('.wj-pdf-viewer').getByRole('button', { name: 'Next page' });
  await expect(next).toBeFocused();
  await expect(next.locator('..')).toHaveCSS('opacity', '1');
  const { violations } = await new AxeBuilder({ page }).include('.wj-pdf-viewer').analyze();
  expect(violations).toEqual([]);
  await page.keyboard.press('Enter');
  await expectPage(viewer, 2);
  await end.focus();
  await page.keyboard.press('Enter');
  await expectPresenting(viewer, false);
  await expect(end).toHaveCount(0);
  await expectPage(viewer, 1);
});

test('Tab never goes to the app behind the presentation', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true });
  await present(page, viewer);
  await scroller(page).focus();
  // Between the last and the first one the focus can be in the window of the browser.
  const isBehind = () =>
    page.evaluate(() => {
      const { activeElement, body } = document;
      return activeElement !== body && !activeElement?.closest('.wj-pdf-viewer');
    });
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 0; press < 6; press++) {
      await page.keyboard.press(key);
      expect(await isBehind()).toBe(false);
    }
  }
});

test('the whole screen of the app stays at the end', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true, fullscreen: true });
  const { canPresent } = await viewer.get();
  test.skip(!canPresent, 'This browser has no whole screen');
  await button(page, 'Full screen').click();
  await expect.poll(() => onScreen(page)).toBe('host-root');
  await present(page, viewer);
  expect(await onScreen(page)).toBe('wj-pdf-viewer');
  await viewer.stopPresenting();
  await expect.poll(() => onScreen(page)).toBe('host-root');
  await expectPresenting(viewer, false);
});

test('nothing changes where there is no document, or no whole screen', async ({ page, viewer }) => {
  await viewer.start({ commands: { present: true } });
  expect(await viewer.present()).toBe(false);
  await page.evaluate(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Not allowed'));
  });
  await viewer.read({ src: SMALL, page: 2, toolbar: true });
  const before = await viewer.get();
  expect(await viewer.present()).toBe(false);
  expect(await viewer.get()).toEqual(before);
});
