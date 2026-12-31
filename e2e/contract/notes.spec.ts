import { expect, type Page } from '@playwright/test';

import { NOTES, RED } from './note-samples';
import { LINKS, ROTATED, SMALL, TEXT, type Box, type Colour, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

const YELLOW = [255, 221, 87];

/** How far two boxes are, at their farthest edge. */
function distance(a: Box | null, b: Box): number {
  if (!a) return Infinity;
  const edges = ({ x, y, width, height }: Box) => [x, y, x + width, y + height];
  const others = edges(b);
  return Math.max(...edges(a).map((edge, index) => Math.abs(edge - others[index])));
}

/** Browsers round the parts of a colour each in its own way. */
function isLike(colour: Colour, wanted: Colour): boolean {
  return colour.every((part, index) => Math.abs(part - wanted[index]) <= 3);
}

/** Opens text.pdf at a zoom of 1, and highlights the title of its first page. */
async function highlighted(viewer: ViewerPage): Promise<void> {
  await viewer.read({ src: TEXT, zoom: 1 });
  await viewer.drawnWithText(1);
  await viewer.highlight(await viewer.titleBox(1), { text: 'Page 1' });
  await expect(viewer.note('Highlight, Page 1')).toBeAttached();
}

test('an app downloads what draws the notes with the first one', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, zoom: 1 });
  await expect(page.locator('.wj-pdf-sheet > canvas').first()).toBeVisible();
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  await viewer.addNote({ kind: 'text', page: 1, x: 60, y: 500, text: 'one' });
  await expect(viewer.note('Text note, one')).toBeAttached();
  const { length } = scripts;
  expect(length).toBeGreaterThan(0);
  await viewer.addNote({ kind: 'text', page: 1, x: 60, y: 400, text: 'two' });
  await expect(viewer.note('Text note, two')).toBeAttached();
  expect(scripts).toHaveLength(length);
  // What writes them in the file comes only when it is needed.
  await viewer.openWithNotes();
  expect(scripts.length).toBeGreaterThan(length);
});

test('each kind has a name, and what it says', async ({ viewer }) => {
  await viewer.read({ src: SMALL, zoom: 1 });
  for (const note of NOTES) {
    await viewer.addNote(note);
  }
  for (const name of [
    'Highlight, the words under it',
    'Text note, Hello',
    'Drawing, An arrow',
    'Picture, A stamp',
  ]) {
    await expect(viewer.note(name)).toBeAttached();
  }
});

test('a highlight stays on its words at any zoom, however the page is turned', async ({
  viewer,
}) => {
  await highlighted(viewer);
  const away = async () =>
    distance(await viewer.note('Highlight, Page 1').boundingBox(), await viewer.titleBox(1));
  for (const rotation of [0, 90, 180, 270] as const) {
    await viewer.turn(rotation);
    for (const zoom of [0.5, 1, 2.5]) {
      await viewer.set({ zoom });
      await viewer.goTo(1);
      await expect.poll(async () => (await viewer.get()).effectiveZoom).toBe(zoom);
      await viewer.drawnWithText(1);
      await expect.poll(away, `turned by ${rotation}, zoom ${zoom}`).toBeLessThan(1);
    }
  }
});

test('the letters are seen through a highlight', async ({ viewer }) => {
  await viewer.read({ src: TEXT, zoom: 2 });
  await viewer.drawnWithText(1);
  const title = await viewer.titleBox(1);
  const before = await viewer.coloursAt(title);
  expect(isLike(before.paper, [255, 255, 255])).toBe(true);
  await viewer.highlight(title);
  await expect.poll(async () => isLike((await viewer.coloursAt(title)).paper, YELLOW)).toBe(true);
  expect(isLike((await viewer.coloursAt(title)).darkest, before.darkest)).toBe(true);
});

test('the words under a highlight are selected and copied', async ({ viewer }) => {
  await highlighted(viewer);
  await viewer.clickTitle(1, 'start');
  await viewer.clickTitle(1, 'end', true);
  // The clicks are 1 px inside: the last letter may be left out, as without notes.
  expect((await viewer.copied()).trim()).toMatch(/^Page/);
  await expect(viewer.selectedNote).toHaveCount(0);
});

test('a link under a drawing goes to its place', async ({ viewer }) => {
  await viewer.read({ src: LINKS, zoom: 1 });
  const area = viewer.areasOf('A page and a place');
  const box = (await area.boundingBox())!;
  const [from, to] = await Promise.all([
    viewer.placeAt(box.x, box.y + box.height / 2),
    viewer.placeAt(box.x + box.width, box.y + box.height / 2),
  ]);
  await viewer.addNote({
    kind: 'drawing',
    page: 1,
    lines: [[from!.x, from!.y, to!.x, to!.y]],
    thickness: 20,
  });
  await expect(viewer.note('Drawing')).toBeAttached();
  await area.click();
  await expect.poll(async () => (await viewer.get()).page).toBe(20);
});

test('goTo brings the reader to a note far away', async ({ page, viewer }) => {
  await viewer.read({ src: TEXT, zoom: 1 });
  const id = await viewer.addNote({
    ...{ kind: 'picture', page: 90, x: 100, y: 100, width: 60, height: 30 },
    ...{ data: RED, alt: 'far' },
  });
  expect(await viewer.goToNote(id!)).toBe(true);
  await expect(viewer.note('Picture, far')).toBeInViewport();
  await expect.poll(async () => (await viewer.get()).page).toBe(90);
  const box = (await viewer.note('Picture, far').boundingBox())!;
  await expect
    .poll(async () => isLike((await viewer.coloursAt(box)).paper, [255, 0, 0]))
    .toBe(true);
  // The image is there, not the frame that takes its place.
  await expect(page.locator('.wj-pdf-notes image')).toHaveCount(1);
});

test('placeAt tells what is under the pointer', async ({ viewer }) => {
  await viewer.read({ src: SMALL, zoom: 1, rotation: 90 });
  expect(await viewer.placeAt(-5, -5)).toBeNull();
  const place = await viewer.placeAt(500, 300);
  expect(place).toMatchObject({ page: 1, rotation: 90 });
  const id = await viewer.addNote({ kind: 'text', text: 'here', ...place! });
  expect(id).not.toBeNull();
  // Its first corner is there, for who reads the page turned.
  await expect
    .poll(async () => {
      const box = await viewer.note('Text note, here').boundingBox();
      return box ? Math.max(Math.abs(box.x - 500), Math.abs(box.y - 300)) : Infinity;
    })
    .toBeLessThan(6);
});

test('a click selects a note, and the keys move it, delete it and bring it back', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, zoom: 1 });
  await viewer.addNote({ kind: 'text', page: 1, x: 60, y: 500, text: 'Hello' });
  const note = viewer.note('Text note, Hello');
  await expect(note).toBeAttached();
  const before = (await note.boundingBox())!;
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);
  await expect(viewer.selectedNote).toBeFocused();
  await expect(viewer.selectedNote).toHaveAccessibleName('Text note, Hello');
  // Its outline is around it, and no other note has one.
  expect(distance(await viewer.selectedNote.boundingBox(), before)).toBeLessThan(3);

  await page.keyboard.press('Shift+ArrowRight');
  // 10 points of the file, in CSS pixels.
  const moved = { ...before, x: before.x + (10 * 96) / 72 };
  await expect.poll(async () => distance(await note.boundingBox(), moved)).toBeLessThan(1);
  await expect(viewer.selectedNote).toBeFocused();

  await page.keyboard.press('Delete');
  await expect(note).toHaveCount(0);
  await expect(page.getByText('Note deleted')).toBeAttached();
  // The keys go on: the focus is on the pages.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(note).toBeAttached();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => distance(await note.boundingBox(), before)).toBeLessThan(1);
});

test('Escape and a click elsewhere leave the note', async ({ page, viewer }) => {
  await highlighted(viewer);
  const box = (await viewer.note('Highlight, Page 1').boundingBox())!;
  const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await click();
  await expect(viewer.selectedNote).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(viewer.selectedNote).toHaveCount(0);
  await click();
  await expect(viewer.selectedNote).toBeFocused();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 150);
  await expect(viewer.selectedNote).toHaveCount(0);
});

test('a drag moves a note, and a drag of its corner makes it larger', async ({ page, viewer }) => {
  await viewer.read({ src: SMALL, zoom: 1 });
  await viewer.addNote({ ...NOTES[3], page: 1, x: 100, y: 400, width: 90, height: 60 });
  const note = viewer.note('Picture, A stamp');
  await expect(note).toBeAttached();
  const before = (await note.boundingBox())!;
  const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
  await page.mouse.click(x, y);
  await expect(viewer.selectedNote).toBeFocused();

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 4 });
  await page.mouse.up();
  const moved = { ...before, x: before.x + 60, y: before.y + 40 };
  await expect.poll(async () => distance(await note.boundingBox(), moved)).toBeLessThan(1);
  await expect(viewer.selectedNote).toBeFocused();

  const [right, bottom] = [moved.x + moved.width, moved.y + moved.height];
  await page.mouse.move(right, bottom);
  await page.mouse.down();
  await page.mouse.move(right + moved.width / 2, bottom + moved.height / 2, { steps: 4 });
  await page.mouse.up();
  const larger = { ...moved, width: moved.width * 1.5, height: moved.height * 1.5 };
  await expect.poll(async () => distance(await note.boundingBox(), larger)).toBeLessThan(1);

  // So small that the handle goes away meanwhile.
  await page.mouse.move(moved.x, moved.y);
  await page.mouse.down();
  await page.mouse.move(moved.x + larger.width * 0.8, moved.y + larger.height * 0.8, { steps: 8 });
  await page.mouse.up();
  const small = {
    x: moved.x + larger.width * 0.8,
    y: moved.y + larger.height * 0.8,
    width: larger.width * 0.2,
    height: larger.height * 0.2,
  };
  await expect.poll(async () => distance(await note.boundingBox(), small)).toBeLessThan(1);

  // Each one is a step of the undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => distance(await note.boundingBox(), larger)).toBeLessThan(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => distance(await note.boundingBox(), moved)).toBeLessThan(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => distance(await note.boundingBox(), before)).toBeLessThan(1);
});

test('the bar changes the selected note with the pointer, also on a page that is turned', async ({
  page,
  viewer,
}) => {
  await viewer.read({ src: SMALL, zoom: 1, rotation: 90 });
  await viewer.addNote({ ...NOTES[3], page: 1, x: 100, y: 300, width: 90, height: 60 });
  const note = viewer.note('Picture, A stamp');
  await expect(note).toBeAttached();
  const before = (await note.boundingBox())!;
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);

  await viewer.noteBar.getByRole('button', { name: 'Larger' }).click({ clickCount: 2 });
  const larger = { ...before, width: before.width * 1.21, height: before.height * 1.21 };
  await expect.poll(async () => distance(await note.boundingBox(), larger)).toBeLessThan(1);

  await viewer.noteBar.getByRole('button', { name: 'Comment' }).click();
  await page.keyboard.type('Why?');
  await page.mouse.click(before.x + before.width / 2, before.y - 60);
  await expect(viewer.noteBar).toHaveCount(0);
  await expect(viewer.note('Picture, A stamp, Why?')).toBeAttached();
});

test('the bar is used with the keys alone', async ({ page, viewer }) => {
  await highlighted(viewer);
  const box = (await viewer.note('Highlight, Page 1').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(viewer.selectedNote).toBeFocused();
  const button = (name: string) => viewer.noteBar.getByRole('button', { name });

  await page.keyboard.press('Tab');
  await expect(button('Yellow')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(button('Green')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button('Green')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+Tab');
  await expect(viewer.selectedNote).toBeFocused();

  // The last one is before the first.
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(button('Delete the note')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(viewer.note('Highlight, Page 1')).toHaveCount(0);
  await expect(viewer.noteBar).toHaveCount(0);
});

test.describe('the highlighter', () => {
  test('highlights what the reader selects, until Escape', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, zoom: 1 });
    await viewer.drawnWithText(1);
    const title = await viewer.titleBox(1);
    const middle = title.y + title.height / 2;
    const drag = async () => {
      await page.mouse.move(title.x + 1, middle);
      await page.mouse.down();
      await page.mouse.move(title.x + title.width / 2, middle, { steps: 3 });
      await page.mouse.move(title.x + title.width - 1, middle, { steps: 3 });
      await page.mouse.up();
    };
    await viewer.takeTool('highlight');
    const note = viewer.note('Highlight, Page 1');
    // The tool comes from the network the first time: what is selected before it comes counts too.
    await drag();
    await expect(note).toHaveCount(1);
    expect(distance(await note.boundingBox(), title)).toBeLessThan(2);
    await expect(page.getByRole('status').filter({ hasText: 'Highlighted' })).toHaveCount(1);
    await expect(viewer.selectedNote).toHaveCount(0);

    // A click selects the note, and writes nothing.
    await page.mouse.click(title.x + title.width / 2, middle);
    await expect(viewer.selectedNote).toBeFocused();
    await expect(note).toHaveCount(1);
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);

    await drag();
    await expect(note).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(note).toHaveCount(0);
    await page.keyboard.press('Escape');
    await drag();
    expect(await page.evaluate(() => String(getSelection()))).toContain('Page 1');
    await expect(note).toHaveCount(0);
  });

  test('highlights over two pages, in one step of the undo', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, zoom: 0.5 });
    await viewer.drawnWithText(1);
    await viewer.drawnWithText(2);
    await viewer.selectTitles(1, 2);
    await viewer.takeTool('highlight');
    const notes = page.locator('.wj-pdf-notes [role="img"]');
    await expect(notes).toHaveCount(2);
    await expect(viewer.note('Highlight, Page 2')).toHaveCount(1);
    await page.locator('.wj-pdf-scroller').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(notes).toHaveCount(0);
  });

  test('stays on the words of the pages that are turned', async ({ page, viewer }) => {
    await viewer.read({ src: ROTATED, zoom: 0.5 });
    for (const rotation of [0, 90] as const) {
      await viewer.turn(rotation);
      for (const number of [1, 2, 3, 4]) {
        await viewer.goTo(number);
        await viewer.drawnWithText(number);
        await viewer.selectTitles(number);
        await viewer.takeTool('highlight');
        const note = page.locator('.wj-pdf-notes [role="img"]');
        await expect(note).toHaveCount(1);
        const title = await viewer.titleBox(number);
        await expect.poll(async () => distance(await note.boundingBox(), title)).toBeLessThan(1.5);
        await viewer.takeTool(null);
        await page.locator('.wj-pdf-scroller').focus();
        await page.keyboard.press('ControlOrMeta+z');
        await expect(note).toHaveCount(0);
      }
    }
  });
});

test.describe('the text tool', () => {
  const field = (page: Page) => page.locator('.wj-pdf-note-field textarea');

  async function takeText(page: Page, viewer: ViewerPage): Promise<void> {
    await viewer.takeTool('text');
    await expect(page.locator('.wj-pdf-scroller')).toHaveClass(/wj-pdf-writing/);
  }

  test('writes where the reader clicks, also over the text', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, zoom: 1 });
    await viewer.drawnWithText(1);
    const { x, y } = await viewer.titleBox(1);
    await takeText(page, viewer);
    await page.mouse.click(x + 20, y + 10);
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('First');
    await page.keyboard.press('Enter');
    await page.keyboard.type('and second line');
    const written = (await field(page).boundingBox())!;
    expect(Math.abs(written.x - x - 20)).toBeLessThan(2);

    // The click only ends the text.
    await page.mouse.click(x + 20, y + 200);
    const note = viewer.note('Text note, First and second line');
    await expect(note).toHaveCount(1);
    await expect(field(page)).toHaveCount(0);
    // The note is where the field was. Its box may have less air above and below.
    const seen = (await note.boundingBox())!;
    expect(Math.abs(seen.x - written.x)).toBeLessThan(2);
    const middle = (box: Box) => box.y + box.height / 2;
    expect(Math.abs(middle(seen) - middle(written))).toBeLessThan(3);
    expect(Math.abs(seen.width - written.width)).toBeLessThan(10);

    await page.mouse.click(x + 20, y + 200);
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(field(page)).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(note).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.wj-pdf-scroller')).not.toHaveClass(/wj-pdf-writing/);
  });

  test('opens a text again with the pointer and with the keys', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, zoom: 1 });
    await viewer.drawnWithText(1);
    const { x, y } = await viewer.titleBox(1);
    await takeText(page, viewer);
    await page.mouse.click(x + 20, y + 100);
    await page.keyboard.type('One');
    await page.keyboard.press('Escape');
    await expect(viewer.selectedNote).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(field(page)).toBeFocused();
    await page.keyboard.type(' two');
    await page.keyboard.press('Escape');
    await expect(viewer.note('Text note, One two')).toHaveCount(1);
    await expect(viewer.selectedNote).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(viewer.selectedNote).toHaveCount(0);

    await page.mouse.dblclick(x + 30, y + 100);
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Three');
    await page.mouse.click(x + 20, y + 200);
    await expect(viewer.note('Text note, Three')).toHaveCount(1);
    await expect(field(page)).toHaveCount(0);
  });

  test('writes upright on the pages that are turned', async ({ page, viewer }) => {
    await viewer.read({ src: ROTATED, zoom: 0.5 });
    await takeText(page, viewer);
    const note = page.locator('.wj-pdf-notes [role="img"]');
    for (const rotation of [0, 90] as const) {
      await viewer.turn(rotation);
      for (const number of [1, 2, 3, 4]) {
        await viewer.goTo(number);
        await viewer.drawnWithText(number);
        const { x, y } = await viewer.titleBox(number);
        await page.mouse.click(x + 5, y + 5);
        await page.keyboard.type('Some words');
        const written = (await field(page).boundingBox())!;
        expect(written.width).toBeGreaterThan(written.height * 2);
        expect(Math.abs(written.x - x - 5)).toBeLessThan(2);
        await page.keyboard.press('Escape');
        await expect(note).toHaveCount(1);
        await expect(field(page)).toHaveCount(0);
        await expect.poll(async () => distance(await note.boundingBox(), written)).toBeLessThan(6);
        await page.keyboard.press('ControlOrMeta+z');
        await expect(note).toHaveCount(0);
      }
    }
  });
});

test.describe('the pen', () => {
  /** The tool comes from the network the first time. */
  async function takePen(page: Page, viewer: ViewerPage): Promise<void> {
    await viewer.takeTool('drawing');
    await expect(page.locator('.wj-pdf-scroller')).toHaveClass(/wj-pdf-drawing/);
  }

  /** From the top left corner of a box to its bottom right one, by the top right one. */
  async function draw(page: Page, { x, y, width, height }: Box): Promise<void> {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + width, y, { steps: 5 });
    await page.mouse.move(x + width, y + height, { steps: 5 });
    await page.mouse.up();
  }

  test('draws over the text, a note for more lines, until Escape', async ({ page, viewer }) => {
    await viewer.read({ src: TEXT, zoom: 1 });
    await viewer.drawnWithText(1);
    const title = await viewer.titleBox(1);
    await takePen(page, viewer);
    await draw(page, title);
    const note = viewer.note('Drawing');
    await expect(note).toHaveCount(1);
    // The line of the reader gives its place to the note, which is as thick as a pen.
    await expect(page.locator('.wj-pdf-line')).toHaveCount(0);
    expect(distance(await note.boundingBox(), title)).toBeLessThan(3);
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await expect(viewer.selectedNote).toHaveCount(0);

    const below = { ...title, y: title.y + 60 };
    await draw(page, below);
    const both = { ...title, height: title.height + 60 };
    await expect.poll(async () => distance(await note.boundingBox(), both)).toBeLessThan(3);
    await expect(note).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => distance(await note.boundingBox(), title)).toBeLessThan(3);

    // A line that is thrown away, and then the tool.
    await page.mouse.move(below.x, below.y);
    await page.mouse.down();
    await page.mouse.move(below.x + 50, below.y, { steps: 3 });
    await expect(page.locator('.wj-pdf-line')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.wj-pdf-line')).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await expect(page.locator('.wj-pdf-scroller')).not.toHaveClass(/wj-pdf-drawing/);
    // The same drag selects text again. From the very corner it would select none.
    const { x, y, width, height } = title;
    await draw(page, { x: x + 2, y: y + 2, width: width - 4, height: height - 4 });
    expect(await page.evaluate(() => String(getSelection()))).toContain('Page');
    expect(distance(await note.boundingBox(), title)).toBeLessThan(3);
  });

  test('draws over a link without following it', async ({ page, viewer }) => {
    await viewer.read({ src: LINKS, zoom: 1 });
    const area = (await viewer.areasOf('A page and a place').boundingBox())!;
    await takePen(page, viewer);
    await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2);
    await expect(viewer.note('Drawing')).toHaveCount(1);
    expect((await viewer.get()).page).toBe(1);
  });

  test('follows the pointer on the pages that are turned', async ({ page, viewer }) => {
    await viewer.read({ src: ROTATED, zoom: 0.5 });
    await takePen(page, viewer);
    const note = page.locator('.wj-pdf-notes [role="img"]');
    for (const rotation of [0, 90] as const) {
      await viewer.turn(rotation);
      for (const number of [1, 2, 3, 4]) {
        await viewer.goTo(number);
        await viewer.drawnWithText(number);
        const { x, y } = await viewer.titleBox(number);
        const wanted = { x: x + 5, y: y + 5, width: 40, height: 20 };
        await draw(page, wanted);
        await expect(note).toHaveCount(1);
        await expect.poll(async () => distance(await note.boundingBox(), wanted)).toBeLessThan(3);
        await page.keyboard.press('ControlOrMeta+z');
        await expect(note).toHaveCount(0);
      }
    }
  });
});
