// Writes the documents of the contract tests in e2e/fixtures/generated/: `npm run fixtures`.
// The content is the same at every run.
//
// encrypted.pdf is in the repository, because pdf-lib cannot encrypt. It is small.pdf with the password
// "sesame" (AES 256), made with the library of qpdf 12. Its command should do the same:
// `qpdf --encrypt sesame owner 256 -- generated/small.pdf encrypted.pdf`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';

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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(new URL('small.pdf', FOLDER), await smallPages());
  writeFileSync(new URL('mixed.pdf', FOLDER), await mixedPages());
  writeFileSync(new URL('heavy.pdf', FOLDER), await heavyPages());
}
