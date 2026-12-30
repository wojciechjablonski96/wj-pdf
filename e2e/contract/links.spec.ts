import { expect, type Locator, type Page } from '@playwright/test';

import { FORBIDDEN_LINKS, SHOWN_LINKS } from '../fixtures/links-source.mjs';
import { endOfLine, LINKS, SMALL, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const TWO_LINES = 'a link that begins and that ends here';

const isOnScroller = (page: Page) =>
  page.evaluate(() => document.activeElement?.classList.contains('wj-pdf-scroller') ?? false);

const scrolled = (page: Page) =>
  page.locator('.wj-pdf-scroller').evaluate(({ scrollTop }) => scrollTop);

/** The page and the place at the top of the window, for the app and for the reader. */
async function arrivedAt(viewer: ViewerPage, page: number, position: number): Promise<void> {
  await expect.poll(async () => (await viewer.get()).page).toBe(page);
  await expect
    .poll(async () => Math.abs(((await viewer.top())?.position ?? 9) - position))
    .toBeLessThan(0.02);
}

test.describe('a link inside the document', () => {
  for (const [name, page, position] of [
    ['A named place', 30, 0.5],
    ['A page and a place', 20, 0.25],
    ['Lower in this page', 1, 0.5],
    ['A rotated page', 5, 0.5],
    ['A cut page', 6, 0.5],
  ] as const) {
    test(`goes to its place: ${name}`, async ({ context, page: tab, viewer }) => {
      await viewer.read({ src: LINKS, zoom: 1 });
      const address = tab.url();
      await viewer.areasOf(name).click();
      await arrivedAt(viewer, page, position);
      expect((await viewer.get()).zoom).toBe(1);
      expect(tab.url()).toBe(address);
      expect(context.pages()).toHaveLength(1);
    });
  }

  test('in two lines is one link, with an area for each line', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    const areas = viewer.areasOf(TWO_LINES);
    await expect(areas).toHaveCount(2);
    // Between the two areas, inside the box of the link, there is only text.
    const words = await page.getByText('with some words after it.', { exact: true }).boundingBox();
    const under = await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x, y)?.closest('.wj-pdf-links, .wj-pdf-text')?.className,
      [words!.x + 40, words!.y + words!.height / 2],
    );
    expect(under).toBe('wj-pdf-text');
    await areas.last().click();
    await arrivedAt(viewer, 12, 0);
  });

  test('opens no tab with the middle button', async ({ context, page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await viewer.areasOf('A named place').click({ button: 'middle' });
    await page.waitForTimeout(300);
    expect(context.pages()).toHaveLength(1);
    expect((await viewer.get()).page).toBe(1);
  });
});

test.describe('the keyboard', () => {
  test('follows a link with Enter, then scrolls with the arrows', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await viewer.link('A named place').focus();
    await page.keyboard.press('Enter');
    await arrivedAt(viewer, 30, 0.5);
    await expect.poll(() => isOnScroller(page)).toBe(true);
    const before = await scrolled(page);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before);
  });

  test('still scrolls when the link with the focus has left', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await viewer.link('The web').focus();
    await page.locator('.wj-pdf-scroller').evaluate((scroller) => (scroller.scrollTop = 20_000));
    await expect.poll(() => isOnScroller(page)).toBe(true);
    const before = await scrolled(page);
    await page.keyboard.press('PageDown');
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 100);
  });
});

test('Tab reaches a document without links', async ({ browserName, page, viewer }) => {
  test.skip(browserName === 'webkit', 'WebKit never gives the focus to what scrolls');
  await viewer.read({ src: SMALL, zoom: 1 });
  await expect(page.locator('.wj-pdf-sheet > canvas').first()).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await isOnScroller(page)).toBe(true);
});

test.describe('a link to the web', () => {
  test('opens a tab that knows nothing of the app', async ({ context, page, viewer }) => {
    const referrers: (string | undefined)[] = [];
    await context.route('https://links.test/**', async (route) => {
      referrers.push((await route.request().allHeaders())['referer']);
      await route.fulfill({ contentType: 'text/html', body: '<title>The web</title>' });
    });
    await viewer.read({ src: LINKS, zoom: 1 });
    const address = page.url();
    const opened = context.waitForEvent('page');
    await viewer.areasOf('The web').click();
    const tab = await opened;
    await tab.waitForURL('https://links.test/web');
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    expect(referrers).toEqual([undefined]);
    expect(page.url()).toBe(address);
    expect((await viewer.get()).status).toBe('ready');
  });

  test('can be stopped by the app', async ({ context, page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await page.locator('.wj-pdf-viewer').evaluate((element) => {
      const stop = (event: Event) => {
        const link = (event.target as Element).closest('a');
        if (link?.target === '_blank') event.preventDefault();
      };
      element.addEventListener('click', stop);
      element.addEventListener('auxclick', stop);
    });
    await viewer.areasOf('The web').click();
    await viewer.areasOf('The web').click({ button: 'middle' });
    await page.waitForTimeout(300);
    expect(context.pages()).toHaveLength(1);
  });

  test('is there only with an address that is safe', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await expect(viewer.link('The web')).toBeAttached();
    // The page has them as text.
    await expect(page.getByText(FORBIDDEN_LINKS[0], { exact: true })).toBeAttached();
    const links = await page
      .locator('.wj-pdf-links')
      .first()
      .locator('a')
      .evaluateAll((all) =>
        all.map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')]),
      );
    expect(links.map(([name]) => name)).toEqual(SHOWN_LINKS);
    for (const [, href] of links) {
      expect(href).toMatch(
        /^(#page=\d+|https:\/\/links\.test\/web|mailto:reader@links\.test|tel:\+390000)$/,
      );
    }
  });
});

test.describe('the text under the links', () => {
  /** How far, in parts of its height, a link is from the text with the same words. */
  const distance = (locator: Locator, name: string) =>
    locator.evaluate((link, text) => {
      const page = link.closest('.wj-pdf-page')!;
      const spans = [...page.querySelectorAll('.wj-pdf-text span')];
      const words = spans.find(({ textContent }) => textContent === text)!.getBoundingClientRect();
      const area = link.querySelector('span')!.getBoundingClientRect();
      const line = Math.min(area.width, area.height);
      const ends = [
        words.left + words.right - area.left - area.right,
        words.top + words.bottom - area.top - area.bottom,
      ].map((difference) => Math.abs(difference) / 2 / line);
      const length = Math.max(area.width, area.height) - Math.max(words.width, words.height);
      return Math.max(...ends, Math.abs(length) / line);
    }, name);

  for (const zoom of [0.5, 3]) {
    test(`is their text at a zoom of ${zoom}`, async ({ page, viewer }) => {
      await viewer.read({ src: LINKS, zoom });
      for (const name of ['A named place', 'A phone']) {
        await expect(page.getByText(name, { exact: true })).toBeAttached();
        await expect(viewer.link(name)).toBeAttached();
        expect(await distance(viewer.link(name), name)).toBeLessThan(0.25);
      }
    });
  }

  for (const [what, number] of [
    ['rotated', 5],
    ['cut', 6],
  ] as const) {
    test(`is their text on a ${what} page, and after a zoom`, async ({ page, viewer }) => {
      await viewer.read({ src: LINKS, zoom: 1, page: number });
      const name = 'Back to the first page';
      const host = page.locator('.wj-pdf-page', { hasText: `Page ${number}` });
      await expect(host.locator('.wj-pdf-links')).toBeAttached();
      // The page next to it has the same link.
      const link = host.getByRole('link', { name, exact: true });
      await viewer.set({ zoom: 2 });
      await expect.poll(async () => (await viewer.get()).effectiveZoom).toBe(2);
      expect(await distance(link, name)).toBeLessThan(0.25);
      await link.locator('span').click();
      await arrivedAt(viewer, 1, 0);
    });
  }
});

test.describe('a selection', () => {
  const selected = (page: Page) =>
    page.evaluate(() => String(getSelection()).replaceAll('\r\n', '\n').trim());

  test('goes through a link', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await expect(viewer.link(TWO_LINES)).toBeAttached();
    const first = (await page.getByText('Some words, and then').boundingBox())!;
    const area = (await viewer.areasOf(TWO_LINES).first().boundingBox())!;
    const last = page.getByText('with some words after it.', { exact: true });
    const end = endOfLine((await last.boundingBox())!);
    await page.mouse.move(first.x + 1, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width / 2, first.y + first.height / 2, { steps: 10 });
    // It grows also over the link.
    expect(await selected(page)).toMatch(/^Some words, and then a link/);
    await page.mouse.move(end.x - 1, end.y, { steps: 20 });
    await page.mouse.up();
    expect((await selected(page)).replaceAll(/\s+/g, ' ')).toBe(
      `Some words, and then ${TWO_LINES} with some words after it.`,
    );
    expect((await viewer.get()).page).toBe(1);
  });

  // In a table of contents the links cover all the text.
  for (const [where, before] of [
    ['outside the page', 200],
    ['in the margin of the page', 40],
  ] as const) {
    test(`that begins ${where} is as without links`, async ({ page, viewer }) => {
      await viewer.read({ src: LINKS, zoom: 1, page: 2 });
      const box = async (chapter: number) =>
        (await viewer
          .areasOf(`Chapter ${chapter}, which is on page ${chapter + 10}`)
          .boundingBox())!;
      const [second, fifth] = [await box(2), await box(5)];
      const drag = async () => {
        await page.mouse.move(second.x - before, second.y + second.height / 2);
        await page.mouse.down();
        await page.mouse.move(second.x + 60, second.y + second.height / 2, { steps: 10 });
        await page.mouse.move(fifth.x + 60, fifth.y + fifth.height / 2, { steps: 20 });
        await page.mouse.up();
        return selected(page);
      };
      const withLinks = await drag();
      expect(withLinks).toContain('which is on page');
      await page.evaluate(() => {
        getSelection()?.removeAllRanges();
        document.querySelectorAll('.wj-pdf-links').forEach((links) => links.remove());
      });
      expect(await drag()).toBe(withLinks);
    });
  }
});

test.describe('the look of a link', () => {
  const under = async (viewer: ViewerPage) => {
    const area = viewer.areasOf('A named place');
    await area.hover();
    return area.evaluate((element) => getComputedStyle(element).backgroundColor);
  };

  test('is a light colour under the pointer, on all its lines', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    expect(await under(viewer)).toBe('rgba(59, 91, 169, 0.12)');
    await viewer.areasOf(TWO_LINES).first().hover();
    const colours = await viewer
      .areasOf(TWO_LINES)
      .evaluateAll((areas) => areas.map((area) => getComputedStyle(area).backgroundColor));
    expect(colours).toEqual(Array(2).fill('rgba(59, 91, 169, 0.12)'));
    await page.addStyleTag({ url: '/material.css' });
    // The primary colour of the host.
    expect(await under(viewer)).toMatch(/^color\(srgb 0 0 0\.78\d* \/ 0\.12\)$/);
    await page.addStyleTag({
      content: '.wj-pdf-viewer { --wj-pdf-link-hover-background: rgb(1 0 0) }',
    });
    expect(await under(viewer)).toBe('rgb(1, 0, 0)');
  });

  test('is a ring with the keyboard, in the light colour also in a dark app', async ({
    page,
    viewer,
  }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    await page.addStyleTag({ content: 'html { color-scheme: dark }' });
    await viewer.link(TWO_LINES).focus();
    const rings = () =>
      viewer.areasOf(TWO_LINES).evaluateAll((areas) =>
        areas.map((area) => {
          const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(area);
          return [outlineWidth, outlineStyle, outlineColor].join(' ');
        }),
      );
    expect(await rings()).toEqual(Array(2).fill('2px solid rgb(59, 91, 169)'));
    await page.addStyleTag({ content: '.wj-pdf-viewer { --wj-pdf-focus-ring-color: rgb(7 0 0) }' });
    expect(await rings()).toEqual(Array(2).fill('2px solid rgb(7, 0, 0)'));
  });
});
