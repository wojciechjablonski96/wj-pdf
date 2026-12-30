// Prints sample.pdf, the document of the examples, with Chromium: `npm run sample`. The file is in the
// repository, and is printed again only when its source changes.
//
// The letters are those that come with pdf.js, not those of the machine, and their licence is free.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';

import { SAMPLE_STYLES, sampleBody } from './sample-source.mjs';

export const SAMPLE = new URL('../../projects/wj-pdf-examples/public/sample.pdf', import.meta.url);

const FONTS = new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url);

function fontFace(file, weight) {
  const data = readFileSync(new URL(file, FONTS)).toString('base64');
  return `@font-face { font-family: Sample; font-weight: ${weight}; src: url(data:font/ttf;base64,${data}) }`;
}

export async function samplePages() {
  const fonts = [
    fontFace('LiberationSans-Regular.ttf', 'normal'),
    fontFace('LiberationSans-Bold.ttf', 'bold'),
  ];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(
      `<html lang="en"><title>Numbers and shapes</title><style>${fonts.join('')}${SAMPLE_STYLES}</style>${sampleBody()}</html>`,
    );
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const file = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
      outline: true,
    });
    // Chromium writes the objects one by one: together and compressed they take less than half.
    return await (await PDFDocument.load(file)).save();
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(SAMPLE, await samplePages());
}
