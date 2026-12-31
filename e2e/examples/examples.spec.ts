import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, type Locator, type Page } from '@playwright/test';

import { test } from './example-test';

/** The first page of sample.pdf, and others. */
const COVER = 'Numbers and shapes';
const CONTENTS = 'Contents';
const WAVES = 'Two waves';
const SMALL_PRINT = 'Small print';

test('the list opens each example, with its title', async ({ example, page }) => {
  // An address that does not exist goes to the list.
  await example.page.goto('#/nothing');
  const links = page.getByRole('link');
  await expect(links).toHaveCount(13);

  for (const title of await links.allTextContents()) {
    await page.getByRole('link', { name: title }).click();
    await expect(page).toHaveTitle(title);
    await expect(page.locator('wj-pdf-viewer')).toBeVisible();
    await page.goto('#/');
  }
});

test('basic: the app and the reader change the page and the zoom', async ({ example, page }) => {
  await example.open('basic');
  await example.expectPage(COVER);
  await expect(page.getByText('Page 1 of 20')).toBeVisible();

  await example.button('Go to page 7').click();
  await example.expectPage(WAVES);
  await expect(page.getByText('Page 7 of 20')).toBeVisible();

  const line = page.getByText('Page 7 of 20');
  const before = await line.textContent();
  await example.button('Whole page').click();
  await expect(line).not.toHaveText(before ?? '');

  await page.locator('.wj-pdf-scroller').hover();
  await page.mouse.wheel(0, 3000);
  await expect(line).toBeHidden();
  await expect(page.getByText(/Page ([89]|1\d) of 20/)).toBeVisible();
});

test('toolbar: the app chooses the commands and the language', async ({ example, page }) => {
  await example.open('toolbar');
  await example.expectPage(COVER);

  await example.button('Next page').click();
  await example.expectPage(CONTENTS);
  await expect(example.button('Download')).toBeVisible();
  await page.getByLabel('Download', { exact: true }).and(page.getByRole('checkbox')).uncheck();
  await expect(example.button('Download')).toHaveCount(0);

  await page.getByLabel('In Italian').check();
  await expect(example.button('Pagina successiva')).toBeVisible();
});

test('toolbar: Ctrl+F opens the search bar, unless it is not wanted', async ({ example, page }) => {
  await example.open('toolbar');
  await page.keyboard.press('Control+f');
  const field = page.getByRole('textbox', { name: 'Find in the document' });
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(field).toBeHidden();
  await page.getByLabel('Search', { exact: true }).uncheck();
  await expect(page.getByRole('button', { name: 'Find', exact: true })).toHaveCount(0);
});

test('toolbar: opens a file of the reader, and says when it cannot', async ({ example, page }) => {
  await example.open('toolbar');
  const file = join(__dirname, '../../projects/wj-pdf-examples/public/not-a-pdf.txt');

  const choose = async (name: string, buffer: Buffer) => {
    await example.button('More commands').click();
    const chooser = page.waitForEvent('filechooser');
    await example.button('Open a file').click();
    await (await chooser).setFiles({ name, mimeType: 'application/pdf', buffer });
  };
  await choose('text.pdf', await readFile(file));
  await expect(page.getByRole('alert')).toHaveText('This file could not be opened.');

  await choose('good.pdf', await readFile(join(file, '../sample.pdf')));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await example.expectPage(COVER);
});

test('layout: a book, one page, a grid, and a row', async ({ example, page }) => {
  await example.open('layout');
  await example.expectPage(COVER);
  // All in one go: a page can leave while they are measured one by one.
  const left = () =>
    page
      .locator('.wj-pdf-page')
      .evaluateAll(
        (pages) => new Set(pages.map((box) => Math.round(box.getBoundingClientRect().x))).size,
      );
  // The cover is in the middle, and the pages of a pair are on its sides.
  await expect.poll(left).toBe(3);
  await example.button('Next').click();
  await example.expectPage(CONTENTS);
  await example.button('One page').click();
  await expect.poll(left).toBe(1);
  await example.expectPage(CONTENTS);
  await example.button('Grid').click();
  await expect(example.button('Grid')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(left).toBeGreaterThan(3);
  await example.button('Row').click();
  await expect(example.button('Row')).toHaveAttribute('aria-pressed', 'true');
  // No page is below another.
  const isRow = () =>
    page.locator('.wj-pdf-page').evaluateAll((pages) => {
      const boxes = pages.map((box) => box.getBoundingClientRect());
      return boxes.length > 1 && boxes.every(({ top }) => top < boxes[0].bottom);
    });
  await expect.poll(isRow).toBe(true);
  await example.expectPage(CONTENTS);
  await example.button('Turn the pages').click();
  await expect(page.locator('.wj-pdf-page:visible')).toHaveCount(1);
});

test('own toolbar: every button works', async ({ example, page }) => {
  await example.open('own-toolbar');
  await example.expectPage(COVER);
  const bar = page.getByRole('group', { name: 'Document' });
  await expect(example.button('Previous')).toBeDisabled();
  await example.button('Next').press('Enter');
  await example.expectPage(CONTENTS);
  await expect(bar).toContainText('2 of 20');
  await example.button('Previous').press('Enter');
  await expect(bar).toContainText('1 of 20');
  // The keyboard stays there, and at the end there is nowhere to go.
  await expect(example.button('Previous')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(bar).toContainText('1 of 20');

  const percent = async () => Number(/(\d+)%/.exec((await bar.textContent()) ?? '')?.[1]);
  const first = await percent();
  await example.button('Larger').click();
  await expect.poll(percent).toBeGreaterThan(first);
  await example.button('Smaller').click();
  await expect.poll(percent).toBe(first);
  await example.button('Whole page').click();
  await expect.poll(percent).toBeLessThan(first);

  const sheet = page.locator('.wj-pdf-page').first();
  const isWide = async () => {
    const box = await sheet.boundingBox();
    return !!box && box.width > box.height;
  };
  expect(await isWide()).toBe(false);
  await example.button('Turn').click();
  await expect.poll(isWide).toBe(true);

  const download = page.waitForEvent('download');
  await example.button('Download').click();
  expect((await download).suggestedFilename()).toBe('Numbers and shapes.pdf');
});

test('search: finds, goes on, and says how many', async ({ example, page }) => {
  await example.open('search');
  await example.expectPage(COVER);
  // The other one is that of the viewer.
  const found = page.getByRole('status').first();
  await page.getByLabel('Find').fill('two waves');
  await expect(found).toHaveText(/^1 of \d+, page \d+$/);
  await page.keyboard.press('Enter');
  await expect(found).toHaveText(/^2 of/);
  await example.button('Previous').click();
  await expect(found).toHaveText(/^1 of/);

  await page.getByLabel('Match case').check();
  await expect(found).toHaveText('Not found');
  await page.getByLabel('Find').fill('');
  await expect(found).toHaveText('');
});

test('outline: goes to a place, opens and closes all', async ({ example, page }) => {
  await example.open('outline');
  const rows = page.getByRole('treeitem');
  await rows.getByText(WAVES).click();
  await example.expectPage(WAVES);
  await expect(page.getByText(`You are in “${WAVES}”`)).toBeVisible();

  const inner = rows.getByText('Greek', { exact: true });
  await example.button('Open all').click();
  await expect(inner).toBeVisible();
  await example.button('Close all').click();
  await expect(inner).toHaveCount(0);
});

test('thumbnails: go to a page, in the size that the reader wants', async ({ example, page }) => {
  await example.open('thumbnails');
  const paper = page.getByRole('option', { name: 'Page 2', exact: true }).locator('canvas');
  await paper.click();
  await example.expectPage(CONTENTS);
  // None while a new canvas takes the place of the old one.
  const width = async () => (await paper.boundingBox())?.width ?? 0;
  await expect.poll(width).toBeGreaterThan(0);
  const before = await width();
  await page.getByLabel('Size').fill('11');
  await expect.poll(width).toBeGreaterThan(before + 50);
});

test('toolbar: the button opens the side panel, unless it is not wanted', async ({
  example,
  page,
}) => {
  await example.open('toolbar');
  await example.button('Side panel').click();
  await expect(page.getByRole('listbox', { name: 'Pages' })).toBeVisible();
  await page.getByRole('tab', { name: 'Outline' }).click();
  await expect(page.getByRole('tree', { name: 'Outline' })).toBeVisible();
  await example.button('Side panel').click();
  await expect(page.getByRole('tree')).toHaveCount(0);
  // On the same tab.
  await example.button('Side panel').click();
  await expect(page.getByRole('tree')).toBeVisible();
  await page.getByLabel('Side panel', { exact: true }).and(page.getByRole('checkbox')).uncheck();
  await expect(example.button('Side panel')).toHaveCount(0);
});

test('password: asks again after a wrong one', async ({ example, page }) => {
  await example.open('password');
  const middleOf = async (part: Locator) => {
    const box = (await part.boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const [x, y] = await middleOf(page.locator('wj-pdf-viewer'));
  const [formX, formY] = await middleOf(page.locator('form'));
  expect(Math.abs(formX - x)).toBeLessThan(2);
  expect(Math.abs(formY - y)).toBeLessThan(20);

  await page.getByLabel('Password').fill('wrong');
  await example.button('Open').click();
  await expect(page.getByRole('alert')).toHaveText('This is not the password.');

  await page.getByLabel('Password').fill('sesame');
  await page.keyboard.press('Enter');
  await example.expectPage('Page 1');
  await expect(page.getByLabel('Password')).toHaveCount(0);
});

test('bytes: the app reads the document itself', async ({ example, page }) => {
  await example.open('bytes');
  await example.expectPage(COVER);
  await expect(page.getByRole('status').first()).toContainText(/The app has read [\d,]+ bytes/);
});

test('errors: says what went wrong, and opens another', async ({ example, page }) => {
  const alert = page.getByRole('alert');
  await example.open('errors');
  await expect(alert).toContainText('There is no such document.');

  // The same again: it fails again, and says so.
  await example.button('A missing file').click();
  await expect(alert).toHaveText('There is no such document.');

  // The document has arrived meanwhile.
  await page.route('**/missing.pdf', async (route) => {
    const response = await page.request.get('sample.pdf');
    await route.fulfill({ response });
  });
  await example.button('Try again').click();
  await example.expectPage(COVER);
  await expect(alert).toHaveText('');

  await example.button('Not a PDF').click();
  await expect(alert).toContainText('This file is not a PDF, or it is damaged.');
  await example.button('A good one').click();
  await example.expectPage(COVER);
});

test('place: the next visit begins where this one ends', async ({ example, page }) => {
  await example.open('place');
  await example.expectPage(COVER);
  const field = page.getByRole('spinbutton').or(page.getByRole('textbox')).first();
  await field.fill('16');
  await field.press('Enter');
  await example.expectPage(SMALL_PRINT);
  await example.button('Zoom in').click();
  const saved = () => page.evaluate(() => localStorage.getItem('wj-pdf-example:sample.pdf'));
  await expect.poll(saved).toContain('"page":16');
  await example.button('More commands').click();
  await example.button('Rotate clockwise').click();
  await expect.poll(saved).toMatch(/"page":16,.*"zoom":\d.*"rotation":90/);
  // Down to the middle of the page, which is taller than the window.
  await page.locator('.wj-pdf-scroller').evaluate((scroller) => (scroller.scrollTop += 200));
  await expect.poll(saved).toMatch(/"position":0\.[1-9]/);
  const before = JSON.parse((await saved()) ?? '');

  await page.reload();
  const sheet = page
    .locator('.wj-pdf-page')
    .filter({ hasText: new RegExp(String.raw`^\d*\s*${SMALL_PRINT}`) });
  await expect(sheet.locator('canvas')).toBeInViewport();
  await expect(field).toHaveValue('16');
  const { position, ...rest } = JSON.parse((await saved()) ?? '');
  expect({ ...rest, position: before.position }).toEqual(before);
  expect(position).toBeCloseTo(before.position, 2);
  // On its side. The title is out of the window, on the right.
  const box = await sheet.boundingBox();
  expect(box?.width).toBeGreaterThan(box?.height ?? Infinity);
});

test('place: begins from the first page when what is kept is not good', async ({
  example,
  page,
}) => {
  await page.addInitScript(() => {
    const kept = new URLSearchParams(location.search).get('kept');
    if (kept) localStorage.setItem('wj-pdf-example:sample.pdf', kept);
  });
  for (const kept of ['{', 'null', '{"page":"x","zoom":null,"rotation":"90"}']) {
    await page.goto(`?kept=${encodeURIComponent(kept)}#/place`);
    await example.expectPage(COVER);
    await expect(page.getByLabel('Zoom', { exact: true })).toHaveValue('page-width');
  }
});

/** What the example of the notes says: the viewer has a status of its own, for screen readers. */
const told = (page: Page) => page.locator('.example-bar [role="status"]');

test('notes: are saved by themselves, and come back', async ({ example, page }) => {
  await example.open('notes');
  await example.expectPage(COVER);
  // They arrive after the document: until then the reader cannot write.
  await expect(told(page)).toHaveText('Saved');
  const words = page.getByLabel('Words');
  await words.fill('Check this number');
  await example.button('Add to this page').click();
  const added = page.getByRole('img', { name: 'Check this number' });
  await expect(added).toBeInViewport();
  const [note, sheet] = [
    await added.boundingBox(),
    await page.locator('.wj-pdf-notes').first().boundingBox(),
  ];
  // A note over the edge of the page has a place in the window too, and nobody sees it.
  expect(note!.y).toBeGreaterThan(sheet!.y);
  await expect(told(page)).toHaveText('Saved');

  await words.fill('Here');
  await page.getByLabel('Put it where I click').check();
  await page.locator('.wj-pdf-scroller').click({ position: { x: 200, y: 200 } });
  await expect(page.getByRole('img', { name: 'Here' })).toBeInViewport();
  await expect(told(page)).toHaveText('Saved');

  await page.reload();
  await expect(page.getByRole('img', { name: 'Here' })).toBeInViewport();
  await page.getByRole('button', { name: 'Text note, Check this number', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Check this number' })).toBeInViewport();
});

test('notes: a signature is there the next time too', async ({ example, page }) => {
  await example.open('notes');
  await example.expectPage(COVER);
  await expect(told(page)).toHaveText('Saved');
  const signing = page.getByRole('dialog', { name: 'Add a signature' });
  await example.button('Add a signature').click();
  await signing.getByRole('radio', { name: 'Type' }).check();
  await signing.getByLabel('Your name').fill('Ada Lovelace');
  await signing.getByLabel('Keep it in the list').check();
  await signing.getByRole('button', { name: 'Add', exact: true }).click();
  const signed = page.getByRole('img', { name: 'Picture, Ada Lovelace', exact: true });
  await expect(signed).toHaveCount(1);
  await expect(told(page)).toHaveText('Saved');

  await page.reload();
  await expect(signed).toHaveCount(1);
  await example.button('Add a signature').click();
  await signing.getByRole('button', { name: 'Ada Lovelace', exact: true }).click();
  await expect(signed).toHaveCount(2);
});

test('notes: what is selected is highlighted', async ({ example, page }) => {
  await example.open('notes');
  await example.expectPage(COVER);
  await expect(told(page)).toHaveText('Saved');
  const words = page.locator('.wj-pdf-text span').first();
  await words.click({ clickCount: 2 });
  const selected = await page.evaluate(() => String(getSelection()).trim());
  expect(selected).not.toBe('');
  // The button leaves the selection where it is.
  await example.button('Highlight').click();
  await expect(
    page.getByRole('img', { name: `Highlight, ${selected}`, exact: true }),
  ).toBeVisible();
  await expect(example.button('Highlight')).toHaveAttribute('aria-pressed', 'true');
});

test('notes: what cannot be read is not written over', async ({ example, page }) => {
  await page.addInitScript(() => localStorage.setItem('wj-pdf-example:notes of sample.pdf', '{'));
  await example.open('notes');
  await expect(told(page)).toContainText('Saving is off');
  await page.getByLabel('Words').fill('New');
  await example.button('Add to this page').click();
  await expect(page.getByRole('img', { name: 'New' })).toBeInViewport();
  await page.waitForTimeout(1500);
  const kept = await page.evaluate(() =>
    localStorage.getItem('wj-pdf-example:notes of sample.pdf'),
  );
  expect(kept).toBe('{');
});

test('look: the app chooses the colours', async ({ example, page }) => {
  await example.open('look');
  await example.expectPage(COVER);
  const viewer = page.locator('.wj-pdf-scroller');
  const colour = () => viewer.evaluate((element) => getComputedStyle(element).backgroundColor);
  const light = await colour();
  await page.getByLabel('Dark').check();
  await expect.poll(colour).not.toBe(light);
  await page.getByLabel('Light').check();
  await page.getByLabel('Forest').check();
  await expect.poll(colour).toBe('rgb(223, 232, 223)');
  const paper = page.locator('.wj-pdf-page').first();
  await page.getByLabel('Sepia').check();
  await expect(paper).toHaveCSS('background-color', 'rgb(244, 236, 216)');
  await page.getByLabel('As the file').check();
  await expect(paper).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
