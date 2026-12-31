import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument, PDFName } from 'pdf-lib';

import { FORBIDDEN_LINKS, SHOWN_LINKS } from './links-source.mjs';
import { NEEDLES } from './search-source.mjs';
import { DETAILS } from './details-source.mjs';
import { FILE } from './file-source.mjs';
import { ENTRIES } from './outline-source.mjs';
import {
  addressPages,
  brokenPages,
  detailedPages,
  filePages,
  heavyPages,
  linkPages,
  mixedPages,
  outlinePages,
  searchPages,
  smallPages,
} from './make-pdf.mjs';

test('the mixed document has 500 pages of three sizes, and a link', async () => {
  const pages = (await PDFDocument.load(await mixedPages())).getPages();

  assert.equal(pages.length, 500);
  assert.equal(new Set(pages.map((page) => `${page.getWidth()}x${page.getHeight()}`)).size, 3);
  assert.equal(pages[0].node.lookup(PDFName.of('Annots')).size(), 1);
});

test('the small document has 3 pages', async () => {
  assert.equal((await PDFDocument.load(await smallPages())).getPageCount(), 3);
});

test('the broken document has 3 pages, but not the second one', async () => {
  const document = await PDFDocument.load(await brokenPages());
  const pages = document.catalog.Pages().Kids();

  assert.equal(pages.size(), 3);
  assert.equal(document.context.lookup(pages.get(1)), undefined);
});

test('the document of links has the good and the bad ones on its first page, and a table of contents', async () => {
  const pages = (await PDFDocument.load(await linkPages())).getPages();
  const linksOf = (page) => page.node.lookup(PDFName.of('Annots')).size();

  assert.equal(pages.length, 40);
  assert.equal(linksOf(pages[0]), SHOWN_LINKS.length + FORBIDDEN_LINKS.length);
  assert.equal(linksOf(pages[1]), 30);
  assert.equal(pages[4].getRotation().angle, 90);
  assert.equal(pages[5].getCropBox().height, 642);
});

test('the document of the addresses has one link of the author, and a page that is turned', async () => {
  const pages = (await PDFDocument.load(await addressPages())).getPages();

  assert.equal(pages.length, 3);
  assert.equal(pages[0].node.lookup(PDFName.of('Annots')).size(), 1);
  assert.equal(pages[1].getRotation().angle, 90);
});

test('the document of the layers has three of them, and two files in it', async () => {
  const { catalog } = await PDFDocument.load(await filePages());
  const names = catalog.lookup(PDFName.of('Names')).lookup(PDFName.of('EmbeddedFiles'));

  assert.equal(
    catalog.lookup(PDFName.of('OCProperties')).lookup(PDFName.of('OCGs')).size(),
    FILE.layers.length,
  );
  // A name and a file for each.
  assert.equal(names.lookup(PDFName.of('Names')).size(), FILE.attachments.length * 2);
});

test('the heavy document has 40 pages', async () => {
  assert.equal((await PDFDocument.load(await heavyPages())).getPageCount(), 40);
});

test('the document of the search has a page turned by the file, and one of another size', async () => {
  const pages = (await PDFDocument.load(await searchPages())).getPages();

  assert.equal(pages.length, 40);
  assert.equal(pages[NEEDLES.landscape - 1].getWidth(), 842);
  assert.equal(pages[NEEDLES.turned - 1].getRotation().angle, 90);
});

test('the document of the outline has its entries, one after the other', async () => {
  const document = await PDFDocument.load(await outlinePages());
  const outline = document.catalog.lookup(PDFName.of('Outlines'));
  const titles = [];
  for (let entry = outline.lookup(PDFName.of('First')); entry;) {
    titles.push(entry.lookup(PDFName.of('Title')).decodeText());
    entry = entry.lookup(PDFName.of('Next'));
  }

  assert.equal(document.getPageCount(), 40);
  assert.deepEqual(
    titles,
    ENTRIES.map(({ title }) => title),
  );
});

test('the detailed document has a page for each name, and a signature over the whole file', async () => {
  const bytes = await detailedPages();
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const text = bytes.toString('latin1');
  const [, start, end, rest] = /ByteRange \[ 0 (\d+) (\d+) (\d+) \]/.exec(text).map(Number);

  assert.equal(document.getPageCount(), DETAILS.pageLabels.length);
  assert.equal(document.getTitle(), DETAILS.properties.title);
  assert.equal(text.slice(start, end), '<3000>');
  assert.equal(end + rest, bytes.length);
});
