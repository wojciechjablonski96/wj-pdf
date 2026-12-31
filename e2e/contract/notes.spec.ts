import { expect } from '@playwright/test';

import { NOTES, RED } from './note-samples';
import { LINKS, SMALL, TEXT, type Box, type Colour, type ViewerPage } from './viewer-page';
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
