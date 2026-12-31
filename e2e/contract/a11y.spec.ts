import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { ROWS } from '../fixtures/tagged-source.mjs';
import { giveManyPages, MANY } from './many-pages';
import { NOTES } from './note-samples';
import { BROKEN, DETAILED, FILED, LINKS, OUTLINE, SEARCH, TAGGED } from './viewer-page';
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

    test('in the tools for the notes', async ({ page, viewer }) => {
      await viewer.start({ commands: { notes: true } });
      await viewer.read({ src: LINKS, zoom: 1, toolbar: true });
      await viewer.drawnWithText(1);
      await button(page, 'Draw').click();
      await expect(page.getByRole('slider', { name: 'Thickness' })).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
      const chooser = page.waitForEvent('filechooser');
      await button(page, 'Add a picture').click();
      const words = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('words') };
      await (await chooser).setFiles(words);
      await expect(page.locator('.wj-pdf-toolbar-failure')).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the properties of the document', async ({ page, viewer }) => {
      await viewer.read({ src: DETAILED, zoom: 1, toolbar: true, propertiesOpen: true });
      const window = page.getByRole('dialog', { name: 'Document properties' });
      await expect(window).toContainText('Not verified by this viewer');
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the attachments and in the layers of the file', async ({ page, viewer }) => {
      const tabs = ['attachments', 'fileLayers'] as const;
      await viewer.read({ src: FILED, toolbar: true, tabs, tab: tabs[0], sidePanelOpen: true });
      await expect(page.getByRole('button', { name: 'table.csv' })).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
      await viewer.set({ tab: tabs[1] });
      await expect(page.getByRole('checkbox', { name: 'Blue' })).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the window for a signature', async ({ page, viewer }) => {
      await viewer.start({ commands: { notes: true } });
      await viewer.read({ src: LINKS, zoom: 1, toolbar: true });
      await viewer.drawnWithText(1);
      const window = page.getByRole('dialog', { name: 'Add a signature' });
      await button(page, 'Add a signature').click();
      await expect(window).toBeVisible();
      expect(await problemsOf(page)).toEqual([]);
      await window.getByRole('radio', { name: 'Type' }).check();
      await window.getByLabel('Your name').fill('Ada');
      await window.getByLabel('Keep it in the list').check();
      expect(await problemsOf(page)).toEqual([]);
      await window.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(window).toHaveCount(0);
      await button(page, 'Add a signature').click();
      await expect(window.getByRole('button', { name: 'Delete Ada' })).toBeVisible();
      await window.getByRole('radio', { name: 'Picture' }).check();
      const words = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('words') };
      await window.locator('input[type="file"]').setInputFiles(words);
      await expect(window.getByRole('alert')).toContainText('must be a PNG');
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the window of the print', async ({ page, viewer }) => {
      await giveManyPages(page);
      await viewer.read({ src: MANY, zoom: 1, toolbar: true });
      await button(page, 'Print').click();
      await expect(page.getByRole('dialog', { name: 'Print' })).toBeVisible();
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

    test('in the panel of the notes, and in its menus', async ({ page, viewer }) => {
      await viewer.read({ src: TAGGED, zoom: 1, sidePanelOpen: true, tabs: ['notes'] });
      for (const note of NOTES) {
        expect(await viewer.addNote(note)).not.toBeNull();
      }
      const panel = page.locator('.wj-pdf-notes-panel');
      await expect(panel.getByRole('grid')).toHaveCount(2);
      expect(await problemsOf(page)).toEqual([]);
      for (const name of [/^Options of the layer/, /^Options of the note/]) {
        await panel.getByRole('button', { name }).first().click();
        await expect(panel.locator('.wj-pdf-notes-menu:popover-open')).toBeVisible();
        expect(await problemsOf(page)).toEqual([]);
        await page.keyboard.press('Escape');
      }
    });

    test('in the search', async ({ page, viewer }) => {
      await viewer.read({ src: SEARCH, zoom: 1, toolbar: true, searchOpen: true });
      await viewer.find({ query: 'the', highlightAll: true });
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in a document that says what its parts are', async ({ page, viewer }) => {
      await viewer.read({ src: TAGGED, zoom: 1 });
      await expect(pageOf(page, 1).getByRole('heading')).toHaveCount(2);
      expect(await problemsOf(page)).toEqual([]);
    });

    test('in the notes over a page', async ({ page, viewer }) => {
      await viewer.read({ src: TAGGED, zoom: 1 });
      for (const note of NOTES) {
        expect(await viewer.addNote(note)).not.toBeNull();
      }
      await expect(page.locator('.wj-pdf-notes').getByRole('img')).toHaveCount(NOTES.length);
      expect(await problemsOf(page)).toEqual([]);
      // One of them with its frame.
      const { x, y, width, height } = (await viewer.note('Text note, Hello').boundingBox())!;
      await page.mouse.click(x + width / 2, y + height / 2);
      await expect(viewer.selectedNote).toBeFocused();
      expect(await problemsOf(page)).toEqual([]);
      // And its bar, with the field of the comment.
      await viewer.noteBar.getByRole('button', { name: 'Comment' }).click();
      await expect(viewer.noteBar.getByRole('textbox', { name: 'Comment' })).toBeFocused();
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

test.describe('a document that says what its parts are', () => {
  test('is read with its headings, lists, pictures and links', async ({ page, viewer }) => {
    await viewer.read({ src: TAGGED, zoom: 1 });
    await expect(pageOf(page, 1)).toMatchAriaSnapshot(`
      - heading "Annual report" [level=1]
      - paragraph:
        - text: Read
        - link "the site"
        - text: before the rest.
      - list:
        - listitem: First point
        - listitem:
          - text: Second point
          - list:
            - listitem: Inner point
      - heading "Figures" [level=2]
      - img "A teal rectangle"
      - paragraph: Una frase in italiano.
      - paragraph:
        - text: Go to
        - link "the end"
        - text: now.
      - text: Foot of the page Une phrase deux fois.
    `);
    const italian = pageOf(page, 1).locator('.wj-pdf-text [lang=it]');
    expect((await italian.allTextContents()).join('')).toBe('Una frase in italiano.');
  });

  test('has only the rows of each page in its table', async ({ page, viewer }) => {
    await viewer.read({ src: TAGGED, zoom: 1, page: 2 });
    const rowsOf = async (number: number) => {
      await expect(pageOf(page, number).getByRole('table')).toHaveCount(1);
      return pageOf(page, number).getByRole('row').count();
    };
    await expect(pageOf(page, 2).getByRole('columnheader')).toHaveCount(2);
    const counts = [await rowsOf(2), await rowsOf(3)];
    expect(Math.min(...counts)).toBeGreaterThan(1);
    // The header is on both pages.
    expect(counts[0] + counts[1]).toBe(ROWS + 2);
  });

  test('is searched and copied as any other', async ({ page, viewer }) => {
    await viewer.read({ src: TAGGED, zoom: 1 });
    await expect(pageOf(page, 1).getByRole('list')).toHaveCount(2);
    const text = page.locator('.wj-pdf-text').first();
    await expect(text).toContainText('Read the site before the rest.');
    expect(await viewer.find({ query: 'the site before' })).toBe(1);
    await expect.poll(() => viewer.marks('wj-pdf-hit')).toEqual(['the site before']);
    await text.evaluate((element) => getSelection()?.selectAllChildren(element));
    expect(await viewer.copied()).toContain(
      'Read the site before the rest.\nFirst point\nSecond point',
    );
  });

  test('has the same tree in the browser', async ({ page, viewer, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium shows its own tree');
    await viewer.read({ src: TAGGED, zoom: 1 });
    await expect(pageOf(page, 1).getByRole('heading')).toHaveCount(2);
    const session = await page.context().newCDPSession(page);
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    const known = nodes
      .filter(({ ignored }) => !ignored)
      .map(({ role, name }) => `${role?.value} ${name?.value ?? ''}`.trim());
    const from = known.indexOf('heading Annual report');
    expect(from).toBeGreaterThan(-1);
    const count = (role: string) => known.filter((node) => node.split(' ')[0] === role).length;
    expect({ list: count('list'), item: count('listitem') }).toEqual({ list: 2, item: 3 });
    expect(known).toContain('image A teal rectangle');
    expect(known).toContain('link the site');
    // The link says it: the text under it is not read a second time.
    expect(known.filter((node) => node === 'StaticText the site')).toHaveLength(0);
  });
});
