// Prints text.pdf and text-rotated.pdf in e2e/fixtures/generated/ with Chromium: `npm run fixtures`.
// The text is the same at every run, the letters are those of the machine.
//
// It is apart from make-pdf.mjs, because the unit tests import that one, and must not load Playwright.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFDocument, degrees } from 'pdf-lib';

import { partsOf } from './text-source.mjs';

const FOLDER = new URL('./generated/', import.meta.url);
const PAGES = 120;
const ANGLES = [0, 90, 180, 270];

const STYLES = `
  @page { size: A4; margin: 20mm }
  body { margin: 0; font: 11pt/1.4 "Times New Roman", serif; white-space: pre }
  section { break-after: page }
  section:last-child { break-after: auto }
  .columns { display: flex; margin: 8mm 0 }
  .columns > div { width: 85mm }
  .title { font: bold 24pt/1.6 Arial, sans-serif }
  .bold { font-weight: bold }
  .small { font-size: 7pt }
  .code { font: 10pt/1.6 Consolas, "Liberation Mono", monospace }
`;

const linesOf = (lines) =>
  lines
    .map(({ kind, text }) => `<div class="${kind}">${text.replaceAll('&', '&amp;')}</div>`)
    .join('');

function sectionOf(page) {
  const { head, left, right, foot } = partsOf(page);
  const columns = [left, right].map((lines) => `<div>${linesOf(lines)}</div>`).join('');
  return `<section>${linesOf(head)}<div class="columns">${columns}</div>${linesOf(foot)}</section>`;
}

/** A4 pages with a number, two columns, and letters of several kinds. */
export async function textPages(count = PAGES) {
  const sections = Array.from({ length: count }, (_, index) => sectionOf(index + 1));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<html lang="en"><style>${STYLES}</style>${sections.join('')}</html>`);
    return await page.pdf({ preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

/** The first four pages of a document, each one rotated in the file by a quarter more. */
export async function rotatedPages(file) {
  const document = await PDFDocument.create();
  const source = await PDFDocument.load(file);
  const pages = await document.copyPages(
    source,
    ANGLES.map((_, index) => index),
  );
  pages.forEach((page, index) => document.addPage(page).setRotation(degrees(ANGLES[index])));
  return document.save();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(FOLDER, { recursive: true });
  const text = await textPages();
  writeFileSync(new URL('text.pdf', FOLDER), text);
  writeFileSync(new URL('text-rotated.pdf', FOLDER), await rotatedPages(text));
}
