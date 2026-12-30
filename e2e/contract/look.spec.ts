import { expect } from '@playwright/test';

import { SMALL, TEXT, type Look } from './viewer-page';
import { test } from './viewer-test';

const LIGHT: Look = {
  background: 'rgb(233, 233, 238)',
  border: 'rgba(0, 0, 0, 0.1)',
  shadow: 'rgba(0, 0, 0, 0.12) 0px 1px 2px 0px, rgba(0, 0, 0, 0.08) 0px 6px 16px 0px',
  radius: '2px',
  waiting: 'rgb(228, 228, 234)',
  scrollbar: 'rgb(128, 128, 138) rgba(0, 0, 0, 0)',
  focusRing: 'rgb(59, 91, 169)',
};

const DARK: Look = {
  ...LIGHT,
  background: 'rgb(27, 27, 31)',
  border: 'rgba(255, 255, 255, 0.12)',
  shadow: 'rgba(0, 0, 0, 0.6) 0px 1px 2px 0px, rgba(0, 0, 0, 0.4) 0px 6px 16px 0px',
  scrollbar: 'rgb(112, 112, 122) rgba(0, 0, 0, 0)',
  focusRing: 'rgb(169, 192, 245)',
};

for (const [scheme, look] of [
  ['light', LIGHT],
  ['dark', DARK],
] as const) {
  test(`the look follows the scheme of the app: ${scheme}`, async ({ page, viewer }) => {
    await viewer.read({ src: SMALL });
    await page.addStyleTag({ content: `html { color-scheme: ${scheme} }` });
    expect(await viewer.look()).toEqual(look);
  });
}

test('an app that names no scheme has the light look', async ({ page, viewer }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await viewer.read({ src: SMALL });
  expect(await viewer.look()).toEqual(LIGHT);
});

test('the app sets each property', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL });
  await page.addStyleTag({
    content: `.wj-pdf-viewer {
      --wj-pdf-background: rgb(1 0 0);
      --wj-pdf-page-border-color: rgb(2 0 0);
      --wj-pdf-page-shadow: 0 3px 0 rgb(3 0 0);
      --wj-pdf-page-border-radius: 4px;
      --wj-pdf-page-waiting-color: rgb(5 0 0);
      --wj-pdf-scrollbar-color: rgb(6 0 0) rgb(6 0 0);
      --wj-pdf-focus-ring-color: rgb(7 0 0);
    }`,
  });
  expect(await viewer.look()).toEqual({
    background: 'rgb(1, 0, 0)',
    border: 'rgb(2, 0, 0)',
    shadow: 'rgb(3, 0, 0) 0px 3px 0px 0px',
    radius: '4px',
    waiting: 'rgb(5, 0, 0)',
    scrollbar: 'rgb(6, 0, 0) rgb(6, 0, 0)',
    focusRing: 'rgb(7, 0, 0)',
  });
});

test('the Material theme follows the colours and the scheme of the app', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL });
  await page.addStyleTag({ url: '/material.css' });
  // The values of the host, in e2e/hosts/<framework>/src/material.scss.
  const light = {
    ...LIGHT,
    background: 'rgb(10, 0, 0)',
    border: 'rgb(20, 0, 0)',
    scrollbar: 'rgb(30, 0, 0) rgba(0, 0, 0, 0)',
    focusRing: 'rgb(0, 0, 200)',
  };
  expect(await viewer.look()).toEqual(light);
  await page.addStyleTag({ content: 'html { color-scheme: dark }' });
  expect(await viewer.look()).toEqual({
    ...DARK,
    background: 'rgb(11, 0, 0)',
    border: 'rgb(21, 0, 0)',
    scrollbar: 'rgb(31, 0, 0) rgba(0, 0, 0, 0)',
    focusRing: 'rgb(200, 200, 255)',
  });
  // Outside any layer the app wins on the theme.
  await page.addStyleTag({ content: '.wj-pdf-viewer { --wj-pdf-background: rgb(1 0 0) }' });
  expect((await viewer.look()).background).toBe('rgb(1, 0, 0)');
});

for (const scheme of ['light', 'dark']) {
  for (const [name, theme, paper] of [
    // 30 % of the colour, over white paper.
    ['the default look', null, [196, 206, 229]],
    ['the Material theme', '/material.css', [179, 179, 239]],
  ] as const) {
    test(`the selected letters stay dark, on the paper of a light page: ${name}, ${scheme}`, async ({
      page,
      viewer,
    }) => {
      await viewer.read({ src: TEXT });
      await page.addStyleTag({ content: `html { color-scheme: ${scheme} }` });
      if (theme) await page.addStyleTag({ url: theme });
      await viewer.drawnWithText(1);
      const colours = await viewer.selectTitle();
      for (const [i, part] of paper.entries()) {
        expect(Math.abs(colours.paper[i] - part)).toBeLessThanOrEqual(3);
      }
      // Over the letters, the colour would make them lighter: 59, 91, 169 at 30 % is 18, 27, 51.
      expect(Math.max(...colours.darkest)).toBeLessThan(12);
    });
  }
}

test('the app sets the colour of the selection, also on a parent of the viewer', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: TEXT });
  await page.addStyleTag({
    content: 'html { --wj-pdf-selection-background: rgb(255 0 0 / 50%) }',
  });
  await viewer.drawnWithText(1);
  const { paper } = await viewer.selectTitle();
  expect(paper[0]).toBeGreaterThan(250);
  expect(Math.abs(paper[1] - 128)).toBeLessThanOrEqual(3);
  expect(Math.abs(paper[2] - 128)).toBeLessThanOrEqual(3);
});

test('the light of a page that waits stays inside the page', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL });
  const host = page.locator('.wj-pdf-page').first();
  // The engine has no more to say about the class.
  await expect(host.locator('canvas')).toBeVisible();
  const width = () => page.locator('.wj-pdf-scroller').evaluate(({ scrollWidth }) => scrollWidth);
  const without = await width();
  await host.evaluate((element) => {
    element.classList.add('wj-pdf-waiting');
    const [light] = element.getAnimations({ subtree: true });
    light.pause();
    // Almost at the end, on the right of the page.
    light.currentTime = 1900;
  });
  // WebKit gives 0 until the light has its size.
  const moved = () =>
    host.evaluate((element) => new DOMMatrix(getComputedStyle(element, '::before').transform).e);
  await expect.poll(moved).toBeGreaterThan(500);
  expect(await width()).toBe(without);
  const animation = (part: 'animationName' | 'animationDelay') =>
    host.evaluate((element, name) => getComputedStyle(element, '::before')[name], part);
  expect(await animation('animationName')).toBe('wj-pdf-waiting');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await animation('animationName')).toBe('wj-pdf-waiting-still');
  // A page that comes quickly never blinks, with motion or without.
  expect(await animation('animationDelay')).toBe('0.4s');
});

test('a page waits until its drawing is in view', async ({ page, viewer }) => {
  const hasWaited = await viewer.watchWaiting();
  await viewer.read({ src: SMALL });
  await expect(page.locator('.wj-pdf-sheet > canvas').first()).toBeVisible();
  await expect(page.locator('.wj-pdf-waiting')).toHaveCount(0);
  expect(await hasWaited()).toBe(true);
});

test('with forced colours the page keeps an edge, and the selection is the one of the system', async ({
  browserName,
  page,
  viewer,
}) => {
  test.skip(browserName !== 'chromium', 'Playwright forces the colours in Chromium only');
  await viewer.read({ src: TEXT });
  await page.addStyleTag({
    content: `.wj-pdf-viewer {
      --wj-pdf-page-border-color: rgb(2 0 0);
      --wj-pdf-page-shadow: 0 3px 0 rgb(3 0 0);
      --wj-pdf-selection-background: rgb(6 0 0);
    }`,
  });
  await page.emulateMedia({ forcedColors: 'active' });
  const system = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('p'));
    const colourOf = (value: string) => {
      probe.style.cssText = `forced-color-adjust: none; color: ${value}`;
      return getComputedStyle(probe).color;
    };
    const colours = {
      edge: colourOf('CanvasText'),
      selection: colourOf('color-mix(in srgb, Highlight 50%, transparent)'),
    };
    probe.remove();
    return colours;
  });
  const look = await viewer.look();
  expect(look.border).toBe(system.edge);
  expect(look.shadow).toBe('none');
  const paper = page.locator('.wj-pdf-page').first();
  expect(await paper.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    'rgb(255, 255, 255)',
  );
  await viewer.drawnWithText(1);
  const selection = await page
    .locator('.wj-pdf-text span')
    .first()
    .evaluate((element) => getComputedStyle(element, '::selection').backgroundColor);
  expect(selection).toBe(system.selection);
});
