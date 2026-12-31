import { readFile } from 'node:fs/promises';

import { expect, type Download, type Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import type { HostNote } from './host-api';
import { NOTES, RED } from './note-samples';
import { ENCRYPTED, fixture, SMALL, type Colour, type ViewerPage } from './viewer-page';
import { test } from './viewer-test';

/** What is asked here of a note in a file. */
interface Read {
  readonly subtype: string;
  readonly hasAppearance: boolean;
  readonly contentsObj: { readonly str: string };
}

/** The notes on the first page of a file: their kind, and their words. */
async function notesIn(download: Download, password?: string): Promise<[string, string][]> {
  const data = new Uint8Array(await readFile(await download.path()));
  const task = getDocument({ data, password, verbosity: 0 });
  const page = await (await task.promise).getPage(1);
  const notes = ((await page.getAnnotations()) as Read[]).filter((note) => note.hasAppearance);
  await task.destroy();
  return notes.map(({ subtype, contentsObj }) => [subtype, contentsObj.str]);
}

async function downloaded(page: Page, ask: () => Promise<unknown>): Promise<Download> {
  const asked = page.waitForEvent('download');
  await ask();
  return asked;
}

async function readWith(viewer: ViewerPage, notes: readonly HostNote[]): Promise<void> {
  await viewer.read({ src: SMALL, zoom: 'page-fit', toolbar: true });
  for (const note of notes) {
    expect(await viewer.addNote(note)).not.toBeNull();
  }
}

const press = (page: Page) =>
  page.locator('.wj-pdf-toolbar-bar').getByRole('button', { name: 'Download' }).click();

test('the toolbar downloads the file with the notes', async ({ page, viewer }) => {
  await readWith(viewer, [
    ...NOTES,
    { kind: 'text', page: 1, x: 60, y: 600, text: 'Zażółć', comment: 'In Polish' },
  ]);
  const download = await downloaded(page, () => press(page));
  expect(download.suggestedFilename()).toBe('small.pdf');
  expect(await notesIn(download)).toEqual([
    ['Highlight', ''],
    ['FreeText', 'Hello'],
    ['Ink', 'An arrow'],
    ['Stamp', ''],
    ['Stamp', 'Zażółć\n\nIn Polish'],
  ]);
  expect(await viewer.told('downloadFailed')).toEqual([]);
});

test('the app downloads the file as it is, or with the notes', async ({ page, viewer }) => {
  await readWith(viewer, NOTES);
  const plain = await downloaded(page, () => viewer.download('plain.pdf'));
  expect((await fixture(SMALL)).equals(await readFile(await plain.path()))).toBe(true);
  const noted = await downloaded(page, () => viewer.download('noted.pdf', true));
  expect(noted.suggestedFilename()).toBe('noted.pdf');
  expect(await notesIn(noted)).toHaveLength(NOTES.length);
});

test('a file with a password keeps it with the notes', async ({ page, viewer }) => {
  await viewer.read({ src: ENCRYPTED, password: 'sesame' });
  await viewer.addNote({ kind: 'text', page: 1, x: 60, y: 300, text: 'Hello' });
  const download = await downloaded(page, () => viewer.download('noted.pdf', true));
  expect(await notesIn(download, 'sesame')).toEqual([['FreeText', 'Hello']]);
  await expect(notesIn(download)).rejects.toThrow('No password given');
});

test('the notes in the file are where they were over it', async ({ viewer }) => {
  const color = '#0000ff';
  // Whole areas of one colour: a stamp, letters that are blocks, a thick line, a highlight.
  await readWith(viewer, [
    { kind: 'picture', page: 1, x: 60, y: 500, width: 100, height: 50, data: RED },
    { kind: 'text', page: 1, x: 60, y: 450, size: 40, color, text: '███→' },
    { kind: 'drawing', page: 1, lines: [[60, 370, 160, 370]], thickness: 40, color },
    { kind: 'highlight', page: 1, quads: [[60, 330, 160, 330, 60, 290, 160, 290]], text: '' },
  ]);
  const notes = viewer.page.locator('.wj-pdf-notes [role="img"]');
  await expect(notes).toHaveCount(4);
  await viewer.page.locator('.wj-pdf-sheet > canvas').first().waitFor();
  const clips = [];
  for (const note of await notes.all()) {
    const { x, y, width, height } = (await note.boundingBox())!;
    // The left half of the text has no arrow.
    clips.push({ x: x + 10, y: y + height / 2 - 5, width: width / 2 - 10, height: 10 });
  }
  const before: Colour[] = [];
  for (const clip of clips) before.push((await viewer.coloursAt(clip)).paper);
  await viewer.openWithNotes();
  for (const [index, clip] of clips.entries()) {
    const farthest = async () => {
      const { paper } = await viewer.coloursAt(clip);
      return Math.max(...paper.map((part, at) => Math.abs(part - before[index][at])));
    };
    // Pictures are saved as JPEG when they have no transparent part.
    await expect.poll(farthest).toBeLessThanOrEqual(4);
  }
});
