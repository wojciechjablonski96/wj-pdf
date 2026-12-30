import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { SAMPLE, samplePages } from './print-sample.mjs';

const read = async (file) => {
  const document = await getDocument({ data: new Uint8Array(file), verbosity: 0 }).promise;
  const pages = await Promise.all(
    Array.from({ length: document.numPages }, (_, index) => document.getPage(index + 1)),
  );
  const texts = await Promise.all(
    pages.map(async (page) => (await page.getTextContent()).items.map(({ str }) => str).join('')),
  );
  return { document, pages, texts };
};

const file = readFileSync(SAMPLE);
let sample;
before(async () => {
  sample = await read(file);
});

test('it is small enough to be in the repository', () => {
  assert.ok(file.length < 500_000, `${file.length} bytes`);
});

test('it has twenty pages, and one of them is landscape', () => {
  const wide = sample.pages.filter((page) => page.view[2] > page.view[3]);

  assert.equal(sample.pages.length, 20);
  assert.deepEqual(
    wide.map((page) => page.pageNumber),
    [7],
  );
});

test('each line of the contents says the number of the page that it goes to', async () => {
  const { document, pages, texts } = sample;
  const links = (await pages[1].getAnnotations()).filter(({ subtype }) => subtype === 'Link');
  const targets = await Promise.all(
    links.map(async ({ dest }) => {
      const place = typeof dest === 'string' ? await document.getDestination(dest) : dest;
      return (await document.getPageIndex(place[0])) + 1;
    }),
  );

  assert.deepEqual(
    targets,
    Array.from({ length: 18 }, (_, index) => index + 3),
  );
  // The first is the number of the page itself. No title has a digit.
  const [, ...written] = texts[1].match(/\d+/g).map(Number);
  assert.deepEqual(written, targets);
});

test('it has a link to the web', async () => {
  const links = await sample.pages[2].getAnnotations();

  assert.ok(links.some(({ url }) => url === 'https://example.com/'));
});

test('it is what its source prints', async () => {
  const printed = await read(await samplePages());
  // Each system has fonts of its own, so the lines end at other words, and lose the space there.
  const words = ({ texts }) => texts.map((text) => text.replaceAll(/\s/g, ''));

  assert.deepEqual(words(sample), words(printed));
});
