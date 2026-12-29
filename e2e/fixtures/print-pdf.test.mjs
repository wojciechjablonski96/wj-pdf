import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { PDFDocument } from 'pdf-lib';

import { rotatedPages, textPages } from './print-pdf.mjs';
import { textOfPage } from './text-source.mjs';

/** The size in points, without the part of a point that a browser rounds. */
const sizeOf = (page) => `${Math.round(page.getWidth())}x${Math.round(page.getHeight())}`;

let file;
before(async () => {
  file = await textPages(5);
});

test('each part of the source is one A4 page', async () => {
  const pages = (await PDFDocument.load(file)).getPages();

  assert.deepEqual(
    pages.map(sizeOf),
    Array.from({ length: 5 }, () => '595x842'),
  );
});

test('the rotated document has a page for each angle', async () => {
  const pages = (await PDFDocument.load(await rotatedPages(file))).getPages();

  assert.deepEqual(
    pages.map((page) => page.getRotation().angle),
    [0, 90, 180, 270],
  );
});

test('the text of a page has a line for each line of the source', () => {
  const lines = textOfPage(3).split('\n');

  assert.equal(lines[0], 'Page 3');
  assert.ok(lines[1].includes('\uFB03'));
  assert.equal(lines.at(-1), 'Small letters at the foot of page 3, as in a note.');
});
