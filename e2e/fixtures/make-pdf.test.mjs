import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument, PDFName } from 'pdf-lib';

import { heavyPages, mixedPages, smallPages } from './make-pdf.mjs';

test('the mixed document has 500 pages of three sizes, and a link', async () => {
  const pages = (await PDFDocument.load(await mixedPages())).getPages();

  assert.equal(pages.length, 500);
  assert.equal(new Set(pages.map((page) => `${page.getWidth()}x${page.getHeight()}`)).size, 3);
  assert.equal(pages[0].node.lookup(PDFName.of('Annots')).size(), 1);
});

test('the small document has 3 pages', async () => {
  assert.equal((await PDFDocument.load(await smallPages())).getPageCount(), 3);
});

test('the heavy document has 40 pages', async () => {
  assert.equal((await PDFDocument.load(await heavyPages())).getPageCount(), 40);
});
