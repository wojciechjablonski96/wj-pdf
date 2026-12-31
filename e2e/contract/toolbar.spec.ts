import { expect, type Locator, type Page } from '@playwright/test';

import { fixture, OUTLINE, SMALL, TEXT, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const bar = (page: Page) => page.getByRole('group', { name: 'PDF toolbar' });
const button = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Page' });
const list = (page: Page) => bar(page).getByRole('combobox', { name: 'Zoom' });
const menu = (page: Page) => page.locator('.wj-pdf-toolbar-menu');

const read = (viewer: ViewerPage) => viewer.read({ src: TEXT, zoom: 1, toolbar: true });

const boxOf = async (element: Locator) => (await element.boundingBox())!;

const styleOf = (element: Locator, property: string) =>
  element.evaluate((found, name) => getComputedStyle(found).getPropertyValue(name), property);

test('the toolbar and the app have the same page, zoom and turn', async ({ page, viewer }) => {
  await read(viewer);
  await expect(bar(page)).toContainText('of 120');
  await button(page, 'Next page').click();
  await expect.poll(async () => (await viewer.get()).page).toBe(2);
  await field(page).fill('40');
  await field(page).press('Enter');
  await expect.poll(async () => (await viewer.get()).page).toBe(40);
  await expect(field(page)).toHaveValue('40');
  await list(page).selectOption('150%');
  expect((await viewer.get()).zoom).toBe(1.5);
  await button(page, 'More commands').click();
  await button(page, 'Rotate clockwise').click();
  expect((await viewer.get()).rotation).toBe(90);

  await viewer.set({ page: 7, zoom: 'page-fit', rotation: 0 });
  await expect(field(page)).toHaveValue('7');
  await expect(list(page).locator('option:checked')).toHaveText('Whole page');
});

test('the keyboard goes through the toolbar, and stays where it is at the last page', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, page: 2, toolbar: true });
  await button(page, 'Previous page').focus();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Next page')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Next page')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect(button(page, 'Next page')).toBeFocused();
  expect(await styleOf(button(page, 'Next page'), 'outline-style')).toBe('solid');
  await page.keyboard.press('Tab');
  await expect(field(page)).toBeFocused();
  // What is there is selected: the reader writes over it.
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await viewer.get()).page).toBe(1);
});

test('every command works with the keyboard alone', async ({ page, viewer }) => {
  await viewer.start({ commands: { openFile: true } });
  await viewer.read({ src: SMALL, toolbar: true });
  // Never out of the page: Firefox gives the focus to its own window there, and takes it back late.
  const pressIn = async (name: string, key = 'Tab', place = bar(page)) => {
    const wanted = place.getByRole('button', { name, exact: true });
    const isThere = () => wanted.evaluate((found) => found === document.activeElement);
    for (let i = 0; i < 10 && !(await isThere()); i++) {
      await page.keyboard.press(key);
    }
    await expect(wanted).toBeFocused();
    await page.keyboard.press('Enter');
  };
  const pressInMenu = async (name: string) => {
    await pressIn('More commands');
    await expect(menu(page)).toBeVisible();
    await pressIn(name, 'Tab', menu(page));
    await expect(menu(page)).toBeHidden();
    await expect(button(page, 'More commands')).toBeFocused();
  };
  const state = async (name: 'page' | 'rotation') => (await viewer.get())[name];

  await pressInMenu('Last page');
  await expect.poll(() => state('page')).toBe(3);
  await pressInMenu('First page');
  await expect.poll(() => state('page')).toBe(1);
  // The turns leave the menu open: one often turns twice.
  await pressIn('More commands');
  await pressIn('Rotate clockwise');
  await expect.poll(() => state('rotation')).toBe(90);
  await pressIn('Rotate counterclockwise');
  await expect.poll(() => state('rotation')).toBe(0);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  const asked = page.waitForEvent('filechooser');
  await pressInMenu('Open a file');
  await asked;
  const download = page.waitForEvent('download');
  await pressInMenu('Download');
  expect((await download).suggestedFilename()).toBe('small.pdf');

  const { effectiveZoom } = await viewer.get();
  await pressIn('Zoom in', 'Shift+Tab');
  await expect.poll(async () => (await viewer.get()).effectiveZoom).toBeGreaterThan(effectiveZoom);
  await pressIn('Next page', 'Shift+Tab');
  await expect.poll(() => state('page')).toBe(2);
  await pressIn('Previous page', 'Shift+Tab');
  await expect.poll(() => state('page')).toBe(1);
});

test('a click in the page field selects it, to write over it', async ({ page, viewer }) => {
  await read(viewer);
  await field(page).click();
  const selected = await field(page).evaluate((input: HTMLInputElement) =>
    input.value.slice(input.selectionStart!, input.selectionEnd!),
  );
  expect(selected).toBe('1');
  await page.keyboard.type('12');
  await expect(field(page)).toHaveValue('12');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await viewer.get()).page).toBe(12);
  await expect(field(page)).toHaveValue('12');
});

test('the app decides the texts and the commands', async ({ page, viewer }) => {
  await viewer.start({ texts: 'it', commands: { rotation: false, zoom: false, present: false } });
  await viewer.read({ src: SMALL, toolbar: true, commands: { zoom: true } });
  const toolbar = page.locator('.wj-pdf-toolbar');
  await expect(toolbar).toContainText('di 3');
  await expect(toolbar.getByRole('button', { name: 'Ingrandisci' })).toBeVisible();
  await toolbar.getByRole('button', { name: 'Altri comandi' }).click();
  await expect(menu(page).getByRole('button')).toHaveText([
    'Stampa',
    'Scarica',
    'Proprietà del documento',
    'Torna indietro',
    'Prima pagina',
    'Ultima pagina',
    'Strumento mano',
  ]);
  const none = {
    back: false,
    search: false,
    zoom: false,
    page: false,
    print: false,
    download: false,
    properties: false,
    layout: false,
    pointerTool: false,
  };
  await viewer.set({ commands: none });
  await expect(toolbar.getByRole('button')).toHaveCount(0);
});

test('the menu closes with Esc and with a command, and the focus goes back', async ({
  page,
  viewer,
}) => {
  await read(viewer);
  const more = button(page, 'More commands');
  for (const close of [
    () => page.keyboard.press('Escape'),
    () => button(page, 'Last page').click(),
  ]) {
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await close();
    await expect(menu(page)).toBeHidden();
    await expect(more).toBeFocused();
  }
  await expect.poll(async () => (await viewer.get()).page).toBe(120);
  await more.click();
  await page.mouse.click(300, 400);
  await expect(menu(page)).toBeHidden();
});

test('a group that the app takes away while it is open leaves no space', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, toolbar: true });
  const more = button(page, 'More commands');
  const place = await boxOf(more);
  await viewer.set({ commands: { download: false } });
  await expect(button(page, 'Download')).toHaveCount(0);
  const { x, width } = await boxOf(more);
  expect(x + width).toBeCloseTo(place.x + place.width, 0);
  const before = await boxOf(list(page));
  await viewer.set({ commands: { download: false, page: false } });
  await expect(field(page)).toHaveCount(0);
  expect((await boxOf(list(page))).height).toBe(before.height);
});

test('the full screen has the toolbar, its menu and the pages', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, toolbar: true, fullscreen: true });
  const isAllowed = await page.evaluate(() => document.fullscreenEnabled === true);
  test.skip(!isAllowed, 'This browser has no full screen');
  await button(page, 'Full screen').click();
  await expect(button(page, 'Exit full screen')).toBeVisible();
  expect(await page.evaluate(() => document.fullscreenElement?.localName)).toBe('host-root');
  await button(page, 'More commands').click();
  await expect(menu(page)).toBeVisible();
  await button(page, 'Last page').click();
  await expect.poll(async () => (await viewer.get()).page).toBe(3);
  await button(page, 'Exit full screen').click();
  await expect(button(page, 'Full screen')).toBeVisible();
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
});

test('the reader opens a file of their own, also twice', async ({ page, viewer }) => {
  await viewer.start({ commands: { openFile: true } });
  await viewer.read({ src: SMALL, toolbar: true });
  const file = { name: 'mine.pdf', mimeType: 'application/pdf', buffer: await fixture(TEXT) };
  for (const count of [1, 2]) {
    await button(page, 'More commands').click();
    const asked = page.waitForEvent('filechooser');
    await button(page, 'Open a file').click();
    await (await asked).setFiles(file);
    await expect.poll(() => viewer.told('fileOpened')).toEqual(Array(count).fill('mine.pdf'));
  }
  await expect(bar(page)).toContainText('of 120');
  const download = page.waitForEvent('download');
  await button(page, 'Download').click();
  expect((await download).suggestedFilename()).toBe('mine.pdf');
});

for (const direction of ['ltr', 'rtl'] as const) {
  for (const isAtTheBottom of [false, true]) {
    const place = isAtTheBottom ? 'above its button' : 'under its button';
    test(`the menu opens ${place}, ${direction}`, async ({ page, viewer }) => {
      await read(viewer);
      const order = isAtTheBottom ? '.wj-pdf-toolbar { order: 1 }' : '';
      await page.addStyleTag({ content: `html { direction: ${direction} } ${order}` });
      const hasPlaces = await page.evaluate(() => CSS.supports('position-area', 'block-end'));
      test.skip(!hasPlaces, 'It opens in the middle of the window');
      await button(page, 'More commands').click();
      const [from, to] = [await boxOf(button(page, 'More commands')), await boxOf(menu(page))];
      if (direction === 'ltr') {
        expect(Math.abs(to.x + to.width - from.x - from.width)).toBeLessThan(1.5);
      } else {
        expect(Math.abs(to.x - from.x)).toBeLessThan(1.5);
      }
      const gap = isAtTheBottom ? from.y - to.y - to.height : to.y - from.y - from.height;
      expect(Math.abs(gap - 4)).toBeLessThan(1.5);
    });
  }
}

test('the button of the side panel and the app open and close it', async ({ page, viewer }) => {
  await viewer.start({ commands: { sidePanel: true } });
  await viewer.read({ src: OUTLINE, toolbar: true });
  const panel = page.locator('.wj-pdf-side-panel');
  await expect(button(page, 'Side panel')).toHaveAttribute('aria-expanded', 'false');
  await button(page, 'Side panel').click();
  await expect(panel).toBeVisible();
  await expect(button(page, 'Side panel')).toHaveAttribute('aria-expanded', 'true');
  expect((await viewer.get()).sidePanelOpen).toBe(true);
  await viewer.set({ sidePanelOpen: false });
  await expect(panel).toHaveCount(0);
  await expect(button(page, 'Side panel')).toHaveAttribute('aria-expanded', 'false');

  // Without the button the panel is still of the app.
  await viewer.set({ commands: { sidePanel: false }, sidePanelOpen: true });
  await expect(button(page, 'Side panel')).toHaveCount(0);
  await expect(panel).toBeVisible();
});

test('a narrow toolbar has less, and all of it is inside', async ({ page, viewer }) => {
  await viewer.start({ commands: { sidePanel: true } });
  await read(viewer);
  // The toolbar is narrow, and the window is not.
  await page.addStyleTag({ content: '.wj-pdf-toolbar { width: 320px }' });
  await expect(button(page, 'Next page')).toBeHidden();
  await expect(button(page, 'Zoom in')).toBeHidden();
  const edges = await boxOf(bar(page));
  expect(edges.width).toBe(320);
  for (const part of [
    button(page, 'Side panel'),
    field(page),
    list(page),
    button(page, 'More commands'),
  ]) {
    const { x, width } = await boxOf(part);
    expect(x).toBeGreaterThanOrEqual(edges.x);
    expect(x + width).toBeLessThanOrEqual(edges.x + edges.width);
  }
});

test('the toolbar grows with the letters of the reader, and the page does not', async ({
  page,
  viewer,
}) => {
  await viewer.start({ commands: { sidePanel: true, notes: true } });
  await read(viewer);
  const sheet = page.locator('.wj-pdf-page').first();
  const [before, paper] = [await boxOf(bar(page)), await boxOf(sheet)];
  await expect(button(page, 'Next page')).toBeVisible();

  await page.addStyleTag({ content: 'html { font-size: 32px }' });
  // As wide as before, it has half of the room.
  await expect(button(page, 'Next page')).toBeHidden();
  const after = await boxOf(bar(page));
  expect(after.height).toBeGreaterThan(before.height * 1.8);
  for (const name of ['Side panel', 'Notes', 'More commands']) {
    const { x, width } = await boxOf(button(page, name));
    expect(width).toBeGreaterThan(56);
    expect(x + width).toBeLessThanOrEqual(after.x + after.width);
  }
  const { width, height } = await boxOf(sheet);
  expect([width, height]).toEqual([paper.width, paper.height]);
});

test('the loading line shows what has arrived, over the edge of the toolbar', async ({
  page,
  viewer,
}) => {
  let answer!: () => void;
  const isTime = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**${SMALL}`, async (route) => {
    await isTime;
    await route.continue();
  });
  await viewer.open({ src: SMALL, toolbar: true });
  const line = page.getByRole('progressbar', { name: 'Loading' });
  await expect(line).toBeVisible();
  const height = (await boxOf(bar(page))).height;
  answer();
  await expect(line).toHaveCount(0);
  expect((await boxOf(bar(page))).height).toBe(height);
});

for (const isOn of [true, false]) {
  test(`Ctrl and the wheel are ${isOn ? 'of the viewer' : 'of the browser'}`, async ({
    page,
    viewer,
  }) => {
    await viewer.read({ src: TEXT, zoom: 1, wheelZoom: isOn });
    const isLeft = await page.locator('.wj-pdf-scroller').evaluate((scroller) => {
      const init = { ctrlKey: true, deltaY: -100, bubbles: true, cancelable: true };
      return scroller.dispatchEvent(new WheelEvent('wheel', init));
    });
    expect(isLeft).toBe(!isOn);
    if (isOn) await expect.poll(async () => (await viewer.get()).zoom).toBeGreaterThan(1);
    else expect((await viewer.get()).zoom).toBe(1);
  });
}

/** Each property of the look, as the browser computed it. */
async function lookOf(page: Page) {
  const more = button(page, 'More commands');
  await more.click();
  const active = await styleOf(more, 'background-color');
  await more.click();
  await expect(menu(page)).toBeHidden();
  await button(page, 'Next page').hover();
  const look = {
    background: await styleOf(bar(page), 'background-color'),
    text: await styleOf(bar(page), 'color'),
    border: await styleOf(menu(page), 'border-top-color'),
    fieldBorder: await styleOf(field(page), 'border-top-color'),
    hover: await styleOf(button(page, 'Next page'), 'background-color'),
    active,
    field: await styleOf(field(page), 'background-color'),
  };
  await page.mouse.move(300, 400);
  return look;
}

const LIGHT = {
  background: 'rgb(249, 249, 251)',
  text: 'rgb(27, 27, 31)',
  border: 'rgb(207, 207, 216)',
  fieldBorder: 'rgb(133, 133, 143)',
  hover: 'rgba(0, 0, 0, 0.06)',
  active: 'rgb(219, 227, 246)',
  field: 'rgb(255, 255, 255)',
};

test('the look of the toolbar follows the app', async ({ page, viewer }) => {
  await read(viewer);
  expect(await lookOf(page)).toEqual(LIGHT);
  await page.addStyleTag({ content: 'html { color-scheme: dark }' });
  expect(await lookOf(page)).toEqual({
    background: 'rgb(43, 42, 51)',
    text: 'rgb(236, 236, 241)',
    border: 'rgb(74, 74, 85)',
    fieldBorder: 'rgb(130, 130, 142)',
    hover: 'rgba(255, 255, 255, 0.09)',
    active: 'rgb(58, 70, 104)',
    field: 'rgb(31, 31, 38)',
  });
  await page.addStyleTag({
    content: `.wj-pdf-toolbar {
      --wj-pdf-toolbar-background: rgb(1 0 0);
      --wj-pdf-toolbar-color: rgb(2 0 0);
      --wj-pdf-toolbar-border-color: rgb(3 0 0);
      --wj-pdf-toolbar-hover-background: rgb(4 0 0);
      --wj-pdf-toolbar-active-background: rgb(5 0 0);
      --wj-pdf-toolbar-field-background: rgb(6 0 0);
      --wj-pdf-toolbar-field-border-color: rgb(7 0 0);
    }`,
  });
  expect(await lookOf(page)).toEqual({
    background: 'rgb(1, 0, 0)',
    text: 'rgb(2, 0, 0)',
    border: 'rgb(3, 0, 0)',
    fieldBorder: 'rgb(7, 0, 0)',
    hover: 'rgb(4, 0, 0)',
    active: 'rgb(5, 0, 0)',
    field: 'rgb(6, 0, 0)',
  });
});

test('the toolbar has the Material theme', async ({ page, viewer }) => {
  await read(viewer);
  await page.addStyleTag({ url: '/material.css' });
  // The values of the host, in e2e/hosts/<framework>/src/material.scss.
  const { hover, ...look } = await lookOf(page);
  expect(look).toEqual({
    background: 'rgb(40, 0, 0)',
    text: 'rgb(50, 0, 0)',
    border: 'rgb(20, 0, 0)',
    fieldBorder: 'rgb(30, 0, 0)',
    active: 'rgb(60, 0, 0)',
    field: 'rgba(0, 0, 0, 0)',
  });
  expect(hover).toMatch(/0\.08\)$/);
});

test('with forced colours, what is off is still seen as off', async ({
  browserName,
  page,
  viewer,
}) => {
  test.skip(browserName !== 'chromium', 'Playwright forces the colours in Chromium only');
  await read(viewer);
  await page.emulateMedia({ forcedColors: 'active' });
  const off = await styleOf(button(page, 'Previous page'), 'color');
  const on = await styleOf(button(page, 'Next page'), 'color');
  expect(off).not.toBe(on);
  expect(await styleOf(button(page, 'Previous page').locator('svg'), 'stroke')).toBe(off);
});
