import { expect } from '@playwright/test';

import {
  ADDRESS_LINES,
  AUTHOR_LINK,
  TURNED_ADDRESS,
  WRITTEN_LINKS,
} from '../fixtures/addresses-source.mjs';
import { ADDRESSES, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

/** What each link of page 1 says, and where it goes. */
const linksOf = ({ page }: ViewerPage) =>
  page
    .locator('.wj-pdf-links')
    .first()
    .locator('a')
    .evaluateAll((all) =>
      all.map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')]),
    );

const AUTHOR = [AUTHOR_LINK.written, AUTHOR_LINK.href];

test('the addresses in the text are links only when the app says so', async ({ page, viewer }) => {
  await viewer.read({ src: ADDRESSES, zoom: 1 });
  await expect(page.getByText(ADDRESS_LINES[0], { exact: true })).toBeAttached();
  await expect.poll(() => linksOf(viewer)).toEqual([AUTHOR]);
  await viewer.set({ textLinks: true });
  // Not the one that may go on in the next line, nor the one under the link of the author.
  const expected = [AUTHOR, ...Object.entries(WRITTEN_LINKS)];
  await expect.poll(() => linksOf(viewer)).toEqual(expected);
  await viewer.set({ textLinks: false });
  await expect.poll(() => linksOf(viewer)).toEqual([AUTHOR]);
});

test('the app can say it once for all its viewers', async ({ viewer }) => {
  await viewer.start({ defaults: { textLinks: true, zoom: 'auto' } });
  await viewer.open({ src: ADDRESSES });
  const name = 'www.addresses.test';
  await expect(viewer.link(name)).toBeAttached();
  await viewer.set({ textLinks: false });
  await expect(viewer.link(name)).toHaveCount(0);
});

test('an address opens a tab that knows nothing of the app', async ({ context, page, viewer }) => {
  await context.route('https://addresses.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>The web</title>' }),
  );
  await viewer.read({ src: ADDRESSES, zoom: 1, textLinks: true });
  const [written, href] = Object.entries(WRITTEN_LINKS)[0];
  await expect(viewer.link(written)).toHaveAttribute('title', href);
  const opened = context.waitForEvent('page');
  await viewer.areasOf(written).click();
  const tab = await opened;
  await tab.waitForURL(href);
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  expect((await viewer.get()).status).toBe('ready');
  expect(page.url()).not.toContain('addresses.test');
});

test('an address has the place of its letters, at any zoom and on a page that is turned', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: ADDRESSES, zoom: 1, page: 2, textLinks: true });
  const area = viewer.areasOf(TURNED_ADDRESS);
  const words = page.getByText(TURNED_ADDRESS, { exact: true }).last();
  const distance = async () => {
    const [link, text] = [await area.boundingBox(), await words.boundingBox()];
    if (!link || !text) return Number.NaN;
    // Not how high the letters are: the font of each machine says it.
    return Math.max(
      Math.abs(link.x + link.width / 2 - text.x - text.width / 2),
      Math.abs(link.y + link.height / 2 - text.y - text.height / 2),
      Math.abs(Math.max(link.width, link.height) - Math.max(text.width, text.height)),
    );
  };
  await expect.poll(distance).toBeLessThan(2);
  await viewer.set({ zoom: 2 });
  await expect.poll(async () => (await viewer.get()).effectiveZoom).toBe(2);
  await expect.poll(distance).toBeLessThan(4);
  await viewer.turn(90);
  await expect.poll(distance).toBeLessThan(4);
});
