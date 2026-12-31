// Writes the documents of the contract tests in e2e/fixtures/generated/: `npm run fixtures`.
// The content is the same at every run.
//
// encrypted.pdf is in the repository, because pdf-lib cannot encrypt. It is small.pdf with the password
// "sesame" (AES 256), made with the library of qpdf 12. Its command should do the same:
// `qpdf --encrypt sesame owner 256 -- generated/small.pdf encrypted.pdf`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';

import { ADDRESS_LINES, AUTHOR_LINK, TURNED_ADDRESS } from './addresses-source.mjs';
import { FORBIDDEN, SHOWN_LINKS, TARGETS } from './links-source.mjs';
import { DETAILS } from './details-source.mjs';
import { FILE } from './file-source.mjs';
import { ENTRIES, OUTLINE_PAGES, TURNED_PAGE } from './outline-source.mjs';
import { NEEDLES, SEARCH_LINES } from './search-source.mjs';

const FOLDER = new URL('./generated/', import.meta.url);

const WORDS =
  'signal angular page render worker canvas layer scroll zoom memory text search native component effect resource'.split(
    ' ',
  );
const A4 = [595, 842];
const SIZES = [A4, A4, [842, 595], A4, [842, 1191]];

/** Pseudo-random numbers from 0 to 1 (Lehmer), so that a document never changes. */
function randomFrom(seed) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

function drawText(page, index, fonts, random) {
  const { width, height } = page.getSize();
  page.drawText(`Page ${index + 1}`, { x: 40, y: height - 50, size: 24, font: fonts.bold });
  for (let y = height - 80, row = 0; y > 230; y -= 12, row++) {
    let line = '';
    while (fonts.text.widthOfTextAtSize(line, 10) < width - 130) {
      line += `${WORDS[Math.floor(random() * WORDS.length)]} `;
    }
    // One page in 50 has the text that the search tests look for.
    const hasNeedle = row === 5 && index % 50 === 0;
    page.drawText(hasNeedle ? 'the needle is here' : line, {
      x: 40,
      y,
      size: 10,
      font: fonts.text,
    });
  }
}

function drawLines(page, random) {
  const width = page.getWidth() - 80;
  const point = () => ({ x: 40 + random() * width, y: 40 + random() * 170 });
  for (let i = 0; i < 250; i++) {
    const color = rgb(random(), random(), random());
    page.drawLine({ start: point(), end: point(), thickness: 0.5, color });
  }
}

/** 500 pages of text and lines, of three sizes. The title of page 1 is a link to page 300. */
export async function mixedPages() {
  const document = await PDFDocument.create();
  const fonts = {
    text: await document.embedFont(StandardFonts.TimesRoman),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
  };
  const random = randomFrom(7);
  const pages = Array.from({ length: 500 }, (_, index) => {
    const page = document.addPage(SIZES[index % SIZES.length]);
    drawText(page, index, fonts, random);
    drawLines(page, random);
    return page;
  });
  const link = document.context.register(
    document.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [40, 785, 140, 815],
      Border: [0, 0, 0],
      Dest: [pages[299].ref, 'Fit'],
    }),
  );
  pages[0].node.set(PDFName.of('Annots'), document.context.obj([link]));
  return document.save();
}

/** Three pages, A4 and one landscape in the middle. */
export async function smallPages() {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.HelveticaBold);
  [A4, [842, 595], A4].forEach((size, index) => {
    document.addPage(size).drawText(`Page ${index + 1}`, { x: 40, y: 500, size: 48, font });
  });
  return document.save();
}

/** Three pages of A4: the second one is not in the file, and no viewer can draw it. */
export async function brokenPages() {
  const document = await PDFDocument.create();
  [1, 2, 3].forEach(() => document.addPage(A4));
  document.catalog.Pages().Kids().set(1, PDFRef.of(9999));
  return document.save({ useObjectStreams: false });
}

/** Pages of 800 by 600 CSS pixels with a black square: quick to open, and easy to count with. */
export async function plainPages(count) {
  const document = await PDFDocument.create();
  for (let i = 0; i < count; i++) {
    document.addPage([600, 450]).drawRectangle({ x: 40, y: 40, width: 99, height: 99 });
  }
  return document.save();
}

/** Landscape pages of 40,000 curves each: slow to draw on purpose. */
export async function heavyPages(count = 40) {
  const document = await PDFDocument.create();
  const random = randomFrom(7);
  const point = () => `${(random() * 842).toFixed(1)} ${(random() * 595).toFixed(1)}`;
  const color = () => `${random().toFixed(2)} ${random().toFixed(2)} ${random().toFixed(2)}`;
  for (let i = 0; i < count; i++) {
    const page = document.addPage([842, 595]);
    const curves = Array.from(
      { length: 40_000 },
      () => `${color()} RG ${point()} m ${point()} ${point()} ${point()} c S`,
    );
    const stream = document.context.flateStream(`0.3 w\n${curves.join('\n')}\n`);
    page.node.set(PDFName.of('Contents'), document.context.register(stream));
  }
  return document.save();
}

/** The size of the letters of links.pdf, and the space between two lines. */
const LINK_SIZE = 12;
const LINK_LINE = 20;

/**
 * 40 pages with links, where the page that a link goes to is far from its own:
 * - page 1 has the good and the bad ones. Those with a place inside a page go to its middle, but
 *   `A page and a place` goes to a quarter, and asks for a zoom. A word begins there;
 * - page 2 is a table of contents: its links cover all the text, and go to pages 11 to 40;
 * - page 5 is rotated by 90, page 6 is cut. Each has a link to page 1.
 */
export async function linkPages() {
  const document = await PDFDocument.create();
  const { context, catalog } = document;
  const fonts = {
    text: await document.embedFont(StandardFonts.TimesRoman),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
  };
  const name = PDFName.of;
  const pages = Array.from({ length: 40 }, () => document.addPage(A4));
  const annotations = new Map(pages.map((page) => [page, []]));

  const write = (page, text, x, y) =>
    page.drawText(text, { x, y, size: LINK_SIZE, font: fonts.text });
  /** The rectangle of a text, up to the lines next to it. */
  const areaOf = (text, x, y) => [
    x,
    y - 6,
    x + fonts.text.widthOfTextAtSize(text, LINK_SIZE),
    y + LINK_LINE - 6,
  ];
  const addLink = (page, Rect, more) =>
    annotations
      .get(page)
      .push(
        context.register(
          context.obj({ Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0], Rect, ...more }),
        ),
      );
  const writeLink = (page, text, y, more, x = 40) => {
    write(page, text, x, y);
    addLink(page, areaOf(text, x, y), more);
  };
  const place = (page, kind, ...numbers) => ({
    Dest: [pages[page - 1].ref, name(kind), ...numbers],
  });
  /** pdf-lib writes a plain text as a name of PDF. */
  const NAMES = ['S', 'N'];
  const actionOf = (action) =>
    action && {
      A: Object.fromEntries(
        Object.entries(action).map(([key, value]) => [
          key,
          !NAMES.includes(key) && typeof value === 'string' ? PDFString.of(value) : value,
        ]),
      ),
    };
  const web = (URI) => actionOf({ S: 'URI', URI });

  pages.forEach((page, index) => {
    page.drawText(`Page ${index + 1}`, { x: 80, y: 740, size: 24, font: fonts.bold });
    write(page, `The text of page ${index + 1}.`, 80, 60);
  });
  pages[4].setRotation(degrees(90));
  pages[5].setCropBox(50, 100, 495, 642);
  const names = [PDFString.of('chapter'), context.obj([pages[29].ref, name('XYZ'), 0, 421, 0])];
  catalog.set(name('Names'), context.obj({ Dests: { Names: names } }));

  write(pages[29], TARGETS['A named place'], 40, 405);
  write(pages[19], TARGETS['A page and a place'], 40, 615);
  // Lower than the link of that page, which would take it in its name.
  write(pages[5], TARGETS['A cut page'], 60, 380);
  // Upright for the reader, on a page that the file turns.
  const turned = { x: 314, y: 40, size: LINK_SIZE, font: fonts.text, rotate: degrees(90) };
  pages[4].drawText(TARGETS['A rotated page'], turned);

  const targets = [
    actionOf({ S: 'GoTo', D: 'chapter' }),
    place(20, 'XYZ', 40, 631.5, 3),
    place(1, 'FitH', 421),
    place(5, 'XYZ', 297.5, 0, null),
    place(6, 'FitR', 60, 300, 200, 421),
    web('https://links.test/web'),
    web('mailto:reader@links.test'),
    web('tel:+390000'),
  ];
  let y = 700;
  targets.forEach((target, index) => {
    writeLink(pages[0], SHOWN_LINKS[index], y, target);
    y -= LINK_LINE;
  });

  // On two lines: from the middle of the first to the middle of the second.
  const [first, second] = ['a link that begins', 'and that ends here'];
  const before = 'Some words, and then ';
  const start = 40 + fonts.text.widthOfTextAtSize(before, LINK_SIZE);
  write(pages[0], before, 40, y);
  write(pages[0], first, start, y);
  write(pages[0], second, 40, y - LINK_LINE);
  write(pages[0], 'with some words after it.', 160, y - LINK_LINE);
  const areas = [areaOf(first, start, y), areaOf(second, 40, y - LINK_LINE)];
  addLink(pages[0], [areas[1][0], areas[1][1], areas[0][2], areas[0][3]], {
    ...place(12, 'Fit'),
    QuadPoints: areas.flatMap(([left, bottom, right, top]) => [
      ...[left, top, right, top],
      ...[left, bottom, right, bottom],
    ]),
  });
  y -= 2 * LINK_LINE;

  for (const [text, action] of Object.entries(FORBIDDEN)) {
    writeLink(pages[0], text, y, actionOf(action));
    y -= LINK_LINE;
  }

  for (let chapter = 1; chapter <= 30; chapter++) {
    const line = 700 - chapter * LINK_LINE;
    write(pages[1], `Chapter ${chapter}, which is on page ${chapter + 10}`, 80, line);
    addLink(pages[1], [80, line - 6, 515, line + LINK_LINE - 6], place(chapter + 10, 'Fit'));
  }
  for (const page of [pages[4], pages[5]]) {
    writeLink(page, 'Back to the first page', 400, place(1, 'Fit'), 80);
  }

  annotations.forEach((refs, page) => page.node.set(name('Annots'), context.obj(refs)));
  return document.save();
}

/**
 * 40 pages, whose texts are in search-source.mjs. The needles are at the edges of their pages, and far
 * from each other: the page of the next one is not in the DOM.
 */
export async function searchPages() {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.TimesRoman);
  const pages = Array.from({ length: 40 }, (_, index) =>
    document.addPage(index + 1 === NEEDLES.landscape ? [842, 595] : A4),
  );
  const write = (page, text, x, y, more) => page.drawText(text, { x, y, size: 12, font, ...more });
  pages.forEach((page, index) => write(page, `Page ${index + 1}`, 40, page.getHeight() / 2));
  SEARCH_LINES.forEach((line, index) => write(pages[0], line, 40, 780 - index * 15));
  const needle = (page, x, y, more) => write(pages[page - 1], 'the needle', x, y, more);
  needle(NEEDLES.top, 40, 830);
  needle(NEEDLES.right, 480, 300);
  needle(NEEDLES.end, 40, 4);
  needle(NEEDLES.landscape, 700, 100);
  pages[NEEDLES.turned - 1].setRotation(degrees(90));
  needle(NEEDLES.turned, 300, 500, { rotate: degrees(90) });
  return document.save();
}

/**
 * Three pages with addresses in their text, which are in addresses-source.mjs. Only one of them has a
 * link of the author.
 */
export async function addressPages() {
  const document = await PDFDocument.create();
  const { context } = document;
  const font = await document.embedFont(StandardFonts.TimesRoman);
  const pages = Array.from({ length: 3 }, () => document.addPage(A4));
  const write = (page, text, x, y, more) => page.drawText(text, { x, y, size: 12, font, ...more });
  ADDRESS_LINES.forEach((line, index) => write(pages[0], line, 40, 780 - index * 20));
  const [y, width] = [500, font.widthOfTextAtSize(AUTHOR_LINK.written, 12)];
  write(pages[0], AUTHOR_LINK.written, 40, y);
  const link = {
    Type: 'Annot',
    Subtype: 'Link',
    Border: [0, 0, 0],
    Rect: [40, y - 3, 40 + width, y + 10],
    A: { S: 'URI', URI: PDFString.of(AUTHOR_LINK.href) },
  };
  pages[0].node.set(PDFName.of('Annots'), context.obj([context.register(context.obj(link))]));
  pages[1].setRotation(degrees(90));
  write(pages[1], TURNED_ADDRESS, 300, 300, { rotate: degrees(90) });
  write(pages[2], 'No address here.', 40, 780);
  return document.save();
}

/** 40 pages, one turned by the file, and the outline that is in outline-source.mjs. */
export async function outlinePages() {
  const document = await PDFDocument.create();
  const { context, catalog } = document;
  const font = await document.embedFont(StandardFonts.HelveticaBold);
  const pages = Array.from({ length: OUTLINE_PAGES }, (_, index) => {
    const page = document.addPage(A4);
    page.drawText(`Page ${index + 1}`, { x: 80, y: 740, size: 24, font });
    return page;
  });
  pages[TURNED_PAGE - 1].setRotation(degrees(90));

  /** Pages that the document does not have are given by their number. */
  const destOf = ([page, kind, ...numbers]) => [pages[page - 1]?.ref ?? page, kind, ...numbers];
  const write = (siblings, Parent) => {
    const refs = siblings.map(() => context.nextRef());
    siblings.forEach(({ title, to, url, style = 0, isOpen, children = [] }, index) => {
      const own = refs[index];
      const below = write(children, own);
      context.assign(
        own,
        context.obj({
          Title: PDFString.of(title),
          Parent,
          F: style,
          ...(index > 0 && { Prev: refs[index - 1] }),
          ...(index < refs.length - 1 && { Next: refs[index + 1] }),
          ...(to && { Dest: destOf(to) }),
          ...(url && { A: { S: 'URI', URI: PDFString.of(url) } }),
          ...(below.length > 0 && {
            First: below[0],
            Last: below.at(-1),
            Count: isOpen ? below.length : -below.length,
          }),
        }),
      );
    });
    return refs;
  };
  const root = context.nextRef();
  const refs = write(ENTRIES, root);
  context.assign(
    root,
    context.obj({ Type: 'Outlines', First: refs[0], Last: refs.at(-1), Count: refs.length }),
  );
  catalog.set(PDFName.of('Outlines'), root);
  return document.save();
}

/**
 * Four pages with names, and all that a file can say of itself: see details-source.mjs. Two places for a
 * signature: one is empty, the other has a signature that nobody made. It covers the whole file, and proves
 * nothing.
 */
export async function detailedPages() {
  const document = await PDFDocument.create({ updateMetadata: false });
  const { context, catalog } = document;
  const { properties, signature } = DETAILS;
  const font = await document.embedFont(StandardFonts.HelveticaBold);
  DETAILS.pageLabels.forEach((name) => {
    document.addPage(A4).drawText(name, { x: 40, y: 500, size: 48, font });
  });
  document.setTitle(properties.title);
  document.setAuthor(properties.author);
  document.setSubject(properties.subject);
  document.setKeywords([properties.keywords]);
  document.setCreator(properties.program);
  document.setProducer(properties.producer);
  document.setCreationDate(properties.created);
  document.setModificationDate(properties.modified);
  const Nums = [0, { S: 'r' }, 2, { S: 'D', P: PDFString.of('A-') }];
  catalog.set(PDFName.of('PageLabels'), context.obj({ Nums }));

  // The numbers of the range are written below, when the length of the file is known.
  const slots = [1111111111, 2222222222, 3333333333];
  const signed = context.register(
    context.obj({
      Type: 'Sig',
      Filter: 'Adobe.PPKLite',
      SubFilter: 'adbe.pkcs7.detached',
      Name: PDFString.of(signature.name),
      Reason: PDFString.of(signature.reason),
      Location: PDFString.of(signature.location),
      M: PDFString.fromDate(signature.date),
      ByteRange: [0, ...slots],
      Contents: PDFHexString.of('3000'),
    }),
  );
  const fields = [{ T: PDFString.of('Signed'), V: signed }, { T: PDFString.of('Empty') }];
  const Fields = fields.map((field) => context.register(context.obj({ FT: 'Sig', ...field })));
  catalog.set(PDFName.of('AcroForm'), context.obj({ SigFlags: 3, Fields }));

  const file = Buffer.from(await document.save({ useObjectStreams: false })).toString('latin1');
  const start = file.indexOf('<3000>');
  const end = start + '<3000>'.length;
  const range = [start, end, file.length - end];
  return Buffer.from(
    slots.reduce(
      (text, slot, index) => text.replace(String(slot), String(range[index]).padStart(10, '0')),
      file,
    ),
    'latin1',
  );
}

/** A page with a square in each layer, and files in it: see file-source.mjs. */
export async function filePages() {
  const document = await PDFDocument.create({ updateMetadata: false });
  const { context, catalog } = document;
  const { side, layers, group, attachments } = FILE;
  const page = document.addPage([side * layers.length, side]);
  const OCGs = layers.map(({ name }) =>
    context.register(context.obj({ Type: 'OCG', Name: PDFString.of(name) })),
  );
  const Properties = Object.fromEntries(OCGs.map((layer, index) => [`L${index}`, layer]));
  const squares = layers.map(
    ({ color }, index) =>
      `/OC /L${index} BDC ${color.join(' ')} rg ${index * side} 0 ${side} ${side} re f EMC`,
  );
  page.node.set(PDFName.of('Contents'), context.register(context.stream(squares.join('\n'))));
  page.node.set(PDFName.of('Resources'), context.obj({ Properties }));
  const D = {
    Order: [[PDFString.of(group), OCGs[0], OCGs[1]]],
    OFF: OCGs.filter((_, index) => layers[index].isHidden),
  };
  catalog.set(PDFName.of('OCProperties'), context.obj({ OCGs, D }));
  for (const { file, text, description } of attachments) {
    await document.attach(new TextEncoder().encode(text), file, { description });
  }
  return document.save();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(new URL('small.pdf', FOLDER), await smallPages());
  writeFileSync(new URL('mixed.pdf', FOLDER), await mixedPages());
  writeFileSync(new URL('broken.pdf', FOLDER), await brokenPages());
  writeFileSync(new URL('heavy.pdf', FOLDER), await heavyPages());
  writeFileSync(new URL('links.pdf', FOLDER), await linkPages());
  writeFileSync(new URL('addresses.pdf', FOLDER), await addressPages());
  writeFileSync(new URL('search.pdf', FOLDER), await searchPages());
  writeFileSync(new URL('outline.pdf', FOLDER), await outlinePages());
  writeFileSync(new URL('details.pdf', FOLDER), await detailedPages());
  writeFileSync(new URL('file.pdf', FOLDER), await filePages());
}
