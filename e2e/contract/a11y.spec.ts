import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { BROKEN, LINKS, OUTLINE, SEARCH } from './viewer-page';
import { test } from './viewer-test';

const pageOf = (page: Page, number: number) =>
  page.getByRole('region', { name: `Page ${number} of`, exact: false });
const scroller = (page: Page) => page.getByRole('region', { name: 'PDF document', exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** What axe finds: each rule, with the elements that break it. */
async function problemsOf(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    // These are about the app around the viewer, which is empty here. And `skip-link` takes the links of
    // the document for links of the app: they lead to a page, not to an element.
    .disableRules(['landmark-one-main', 'page-has-heading-one', 'region', 'skip-link'])
    .analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(', ')}`);
}

for (const scheme of ['light', 'dark']) {
  test.describe(`axe finds nothing, ${scheme}`, () => {
    test.beforeEach(({ page, viewer }) => {
      expect(viewer).toBeDefined();
      return page.addStyleTag({ content: `html { color-scheme: ${scheme} }` });
    });

    test('in the pages, with their links, and in the menu', async ({ page, viewer }) => {
      await viewer.read({ src: LINKS, zoom: 1, toolbar: true });
      await viewer.drawnWithText(1);
      expect(await problemsOf(page)).toEqual([]);
      await button(page, 'More commands').click();
      await expect(button(page, 'Rotate clockwise')).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the side panel', async ({ page, viewer }) => {
      await viewer.read({ src: OUTLINE, zoom: 1, toolbar: true, sidePanelOpen: true });
      await expect(page.locator('.wj-pdf-thumbnails canvas').first()).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
      await viewer.set({ tab: 'outline' });
      await expect(page.getByRole('treeitem').first()).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the search', async ({ page, viewer }) => {
      await viewer.read({ src: SEARCH, zoom: 1, toolbar: true, searchOpen: true });
      await viewer.find({ query: 'the', highlightAll: true });
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in a page that cannot be shown', async ({ page, viewer }) => {
      await viewer.read({ src: BROKEN, zoom: 1, page: 2 });
      await expect(pageOf(page, 2)).toHaveText('This page cannot be shown');
      expect(await viewer.told('pageFailed')).toEqual([2]);
      expect(await problemsOf(page)).toEqual([]);
    });
  });
}

test('the keyboard goes from the toolbar into the document, and on from where a link leads', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: LINKS, zoom: 1, toolbar: true });
  await expect(viewer.link('A named place')).toBeAttached();
  await button(page, 'More commands').focus();
  await page.keyboard.press('Tab');
  await expect(scroller(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(viewer.link('A named place')).toBeFocused();

  await viewer.link('A cut page').focus();
  await page.keyboard.press('Enter');
  await expect(pageOf(page, 6)).toBeFocused();
  const link = pageOf(page, 6).getByRole('link', { name: 'Back to the first page' });
  await expect(link).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  // The one key has not changed the order for the next ones.
  await expect(page.locator('.wj-pdf-links > a[tabindex]')).toHaveCount(0);
  await page.keyboard.press('Shift+Tab');
  await expect(link).not.toBeFocused();
});

test('Tab goes to the first link in the window, and not to those above it', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: LINKS, zoom: 1 });
  await viewer.goTo(6);
  const link = pageOf(page, 6).getByRole('link', { name: 'Back to the first page' });
  await expect(link).toBeAttached();
  // The one that the browser would take.
  const above = pageOf(page, 5).getByRole('link', { name: 'Back to the first page' });
  await expect(above).toBeAttached();
  await expect(above).not.toBeInViewport();
  await scroller(page).focus();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
});
