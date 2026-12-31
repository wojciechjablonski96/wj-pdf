// Prints text.pdf, text-rotated.pdf and tagged.pdf in e2e/fixtures/generated/ with Chromium: `npm run fixtures`.
// The text is the same at every run, the letters are those of the machine.
//
// It is apart from make-pdf.mjs, because the unit tests import that one, and must not load Playwright.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, degrees } from 'pdf-lib';

import { TAGGED, TWICE } from './tagged-source.mjs';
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

async function print(html, options) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    return await page.pdf({ preferCSSPageSize: true, ...options });
  } finally {
    await browser.close();
  }
}

/** A4 pages with a number, two columns, and letters of several kinds. */
export function textPages(count = PAGES) {
  const sections = Array.from({ length: count }, (_, index) => sectionOf(index + 1));
  return print(`<html lang="en"><style>${STYLES}</style>${sections.join('')}</html>`, {
    tagged: false,
  });
}

/** A document that says what its parts are. One of them is twice in its parent, as no browser writes. */
export async function taggedPages() {
  const document = await PDFDocument.load(await print(TAGGED, { tagged: true }));
  const { context } = document;
  const found = context
    .enumerateIndirectObjects()
    .find(([, object]) => object instanceof PDFDict && languageOf(object) === TWICE);
  if (!found) {
    throw new Error(`Chromium has written no part in the language ${TWICE}.`);
  }
  const [ref, element] = found;
  const parent = context.lookup(element.get(PDFName.of('P')), PDFDict);
  parent.lookup(PDFName.of('K'), PDFArray).push(ref);
  return document.save();
}

function languageOf(element) {
  const language = element.lookup(PDFName.of('Lang'));
  return language instanceof PDFString ? language.decodeText() : null;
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
  writeFileSync(new URL('tagged.pdf', FOLDER), await taggedPages());
}
