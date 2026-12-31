import type { PDFDocumentProxy } from 'pdfjs-dist';

import { savedNote } from '../../testing/note-samples';
import { closeFiles, notesIn, openFile } from '../../testing/open-file';
import { emptyPages } from '../../testing/raw-pdf';
import { Loader } from './loader';
import { rightOf } from './note-shapes';
import type { WjPdfNote } from './note-types';
import { plainText, writeNotes } from './notes-pdf';

afterEach(() => {
  closeFiles();
  vi.restoreAllMocks();
});

const PAGE = emptyPages([
  [600, 450],
  [600, 450],
  [600, 450],
]);

const note = (kind: Parameters<typeof savedNote>[0], members: object = {}) =>
  savedNote(kind, members) as WjPdfNote;

/** A picture of one colour, as a `data:` address. */
function pictureOf(color: string, width = 4, height = 2): string {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d')!;
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  return canvas.toDataURL('image/png');
}

/** A picture that is red on the left and blue on the right, as a `data:` address. */
function twoColours(): string {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 40, height: 40 });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, 20, 40);
  context.fillStyle = '#0000ff';
  context.fillRect(20, 0, 20, 40);
  return canvas.toDataURL('image/png');
}

/** The sizes of the pictures that pdf.js gets for these notes. */
async function pixelsOf(notes: readonly WjPdfNote[]): Promise<number[][]> {
  const file = await openFile(PAGE);
  const put = vi.spyOn(file.document.annotationStorage, 'setValue');
  // It takes the pictures with it, so their sizes are read before.
  const sizes: number[][] = [];
  put.mockImplementation((_, { bitmap }: { bitmap?: ImageBitmap }) => {
    if (bitmap) sizes.push([bitmap.width, bitmap.height]);
  });
  await writeNotes(file, notes);
  return sizes;
}

/** The file with these notes, opened again. */
async function written(notes: readonly WjPdfNote[], warn?: (message: string) => void) {
  const data = await writeNotes(await openFile(PAGE), notes, warn);
  return (await openFile(data!)).document;
}

/** Draws a page, a pixel for each point, and gives the colour at these places of it, upwards. */
async function coloursIn(document: PDFDocumentProxy, places: [number, number][], page = 1) {
  const proxy = await document.getPage(page);
  const viewport = proxy.getViewport({ scale: 1 });
  const canvas = window.document.createElement('canvas');
  Object.assign(canvas, { width: viewport.width, height: viewport.height });
  await proxy.render({ canvas, viewport }).promise;
  const context = canvas.getContext('2d')!;
  return places.map(([x, y]) => [
    ...context.getImageData(x, viewport.height - y, 1, 1).data.slice(0, 3),
  ]);
}

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];
const BLUE = [0, 0, 255];

describe('plainText', () => {
  it('is for the letters that every program has', () => {
    for (const text of ['Hello, "world"!', 'Perché no? È così', '12 € – ‘yes’ … ™', 'ŒœŠšŽžŸ']) {
      expect(plainText(text)).toBe(text);
    }
    for (const text of ['Zażółć', 'Привет', '你好', 'שלום', '👍', '→', '\u0007', '\xad']) {
      expect(plainText(text), text).toBeNull();
    }
  });

  it('writes in one way what is written in more', () => {
    expect(plainText('e\u0300')).toBe('è');
    expect(plainText('a\tb\xa0c')).toBe('a b c');
    expect(plainText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
  });
});

describe('writeNotes', () => {
  it('writes a text, with who wrote it', async () => {
    const document = await written([
      note('text', { x: 100, y: 400, text: 'Hello\nworld', color: '#ff0000', author: 'Żaneta' }),
    ]);
    const [text, ...others] = await notesIn(document);
    expect(others).toEqual([]);
    expect(text).toMatchObject({ subtype: 'FreeText', hasAppearance: true });
    expect(text.contentsObj.str).toBe('Hello\nworld');
    expect(text.titleObj.str).toBe('Żaneta');
    expect(text.rect[0]).toBeCloseTo(100, 1);
    expect(text.rect[3]).toBeCloseTo(400, 1);
    // Two lines of letters of size 14.
    expect(text.rect[1]).toBeCloseTo(400 - 2 * 14 * 1.35, 1);
  });

  it('gives a shape to each letter that every program has', async () => {
    const signs = 'ŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™¡¿ßÿ';
    const alone = [...signs].map((text, at) => note('text', { id: String(at), size: 60, text }));
    const read = await notesIn(await written(alone));
    expect(read.map(({ contentsObj }) => contentsObj.str).join('')).toBe(signs);
    for (const { subtype, hasAppearance, contentsObj } of read) {
      expect([subtype, hasAppearance], contentsObj.str).toEqual(['FreeText', true]);
    }
  });

  it('writes the comment of a text after its words, and that of the others alone', async () => {
    const document = await written([
      note('highlight', { comment: 'Why?' }),
      note('text', { text: 'Hello', comment: 'Said the reader' }),
      note('text', { id: 'other', text: 'Привет', comment: 'Said the other' }),
    ]);
    const texts = (await notesIn(document)).map(({ contentsObj }) => contentsObj.str);
    expect(texts).toEqual(['Why?', 'Hello\n\nSaid the reader', 'Привет\n\nSaid the other']);
  });

  it('writes a drawing, and its dots', async () => {
    const lines = [
      [100, 100, 200, 100, 200, 200],
      [300, 300],
    ];
    const document = await written([
      note('drawing', { page: 1, lines, color: '#ff0000', thickness: 10 }),
    ]);
    const [ink] = await notesIn(document);
    expect(ink).toMatchObject({ subtype: 'Ink', rect: [95, 95, 305, 305] });
    expect(ink.inkLists).toHaveLength(2);
    expect(
      await coloursIn(document, [
        [150, 100],
        [200, 150],
        [300, 300],
        [150, 150],
      ]),
    ).toEqual([RED, RED, RED, WHITE]);
  });

  it('gives the file as it is when no note is left', async () => {
    const file = await openFile(PAGE);
    expect(await writeNotes(file, [note('picture')])).toEqual(PAGE);
    expect(await writeNotes(file, [])).toEqual(PAGE);
  });

  it('puts the highlights under the others, and keeps the order', async () => {
    const document = await written([
      note('text', { id: '1', text: 'low' }),
      note('highlight', { comment: 'first' }),
      note('text', { id: '2', text: 'high' }),
      note('highlight', { id: '3', comment: 'second' }),
    ]);
    const texts = (await notesIn(document)).map(({ contentsObj }) => contentsObj.str);
    expect(texts).toEqual(['first', 'second', 'low', 'high']);
  });

  it('writes in a file with a password, which stays protected', async () => {
    const file = await openFile('/wj-test/encrypted.pdf', 'sesame');
    const data = await writeNotes(file, [note('text')]);
    const [text] = await notesIn((await openFile(data!.slice(), 'sesame')).document);
    expect(text.contentsObj.str).toBe('Hello');
    const loader = new Loader({ assets: '/wj-test/pdfjs/' });
    const close = loader.load(data!);
    await vi.waitFor(() => expect(loader.state().status).toBe('password'), 10_000);
    close();
  });

  it('writes twice at the same time, and leaves nothing in the document', async () => {
    const file = await openFile(PAGE);
    const texts = ['one', 'two'];
    const files = await Promise.all(
      texts.map((text) =>
        writeNotes(file, [
          note('text', { text }),
          note('picture', { page: 1, data: pictureOf('#ff0000') }),
        ]),
      ),
    );
    for (const [index, data] of files.entries()) {
      const notes = await notesIn((await openFile(data!)).document);
      expect(notes.map(({ subtype }) => subtype)).toEqual(['FreeText', 'Stamp']);
      expect(notes[0].contentsObj.str).toBe(texts[index]);
    }
    expect(file.document.annotationStorage.size).toBe(0);
    expect(await notesIn(file.document)).toEqual([]);
  });

  it('gives nothing when the document is closed meanwhile', async () => {
    const file = await openFile(PAGE);
    const early = writeNotes(file, [note('text')]);
    closeFiles();
    expect(await early).toBeNull();
    expect(await writeNotes(file, [note('text')])).toBeNull();
  });

  it('gives nothing when the document is closed while pdf.js writes', async () => {
    const file = await openFile(PAGE);
    vi.spyOn(file.document, 'saveDocument').mockImplementation(() => {
      closeFiles();
      return new Promise(() => undefined);
    });
    expect(await writeNotes(file, [note('text')])).toBeNull();
  });

  it('fails when pdf.js cannot write, and the next time it can', async () => {
    const file = await openFile(PAGE);
    vi.spyOn(file.document, 'saveDocument').mockRejectedValueOnce(new Error('no room'));
    await expect(writeNotes(file, [note('text')])).rejects.toMatchObject({
      name: 'WjPdfError',
      kind: 'unknown',
    });
    expect(file.document.annotationStorage.size).toBe(0);
    expect(await writeNotes(file, [note('text')])).not.toBeNull();
  });
});

describe('writeNotes, a highlight', () => {
  it('writes a highlight, also where its lines are one over the other', async () => {
    const quads = [
      [100, 400, 300, 400, 100, 380, 300, 380],
      [100, 385, 200, 385, 100, 360, 200, 360],
    ];
    const document = await written([note('highlight', { quads, color: '#ff0000' })]);
    const [highlight] = await notesIn(document);
    expect(highlight).toMatchObject({ subtype: 'Highlight', rect: [100, 360, 300, 400] });
    expect([...highlight.quadPoints!]).toHaveLength(16);
    const places: [number, number][] = [
      [150, 395],
      [150, 382],
      [150, 370],
      [250, 382],
      [250, 370],
    ];
    expect(await coloursIn(document, places)).toEqual([RED, RED, RED, RED, WHITE]);
  });

  it('writes a highlight of slanted lines, also one over the other', async () => {
    const quads = [
      [100, 200, 200, 300, 120, 180, 220, 280],
      [110, 190, 210, 290, 130, 170, 230, 270],
    ];
    const document = await written([note('highlight', { quads, color: '#ff0000' })]);
    expect(
      await coloursIn(document, [
        [155, 245],
        [165, 235],
        [175, 225],
        [110, 280],
      ]),
    ).toEqual([RED, RED, RED, WHITE]);
  });
});

describe('writeNotes, a text as a picture', () => {
  it('writes letters that not every program has as a picture, with its words', async () => {
    const text = '█████\n→';
    const document = await written([
      note('text', { x: 100, y: 400, size: 40, color: '#ff0000', text }),
    ]);
    const [stamp] = await notesIn(document);
    expect(stamp).toMatchObject({ subtype: 'Stamp', hasAppearance: true });
    expect(stamp.contentsObj.str).toBe(text);
    expect(await coloursIn(document, [[150, 370]])).toEqual([RED]);
  });

  it.each([
    [0, [300, 146, null, 200]],
    [90, [300, 200, 354, null]],
    [180, [null, 200, 300, 254]],
    [270, [246, null, 300, 200]],
  ])('turns a text by %i, in both forms', async (rotation, sides) => {
    for (const text of ['Hello', '█████']) {
      const place = { x: 300, y: 200, size: 40, rotation };
      const [read] = await notesIn(await written([note('text', { ...place, text })]));
      // The sides that do not depend on the letters.
      sides.forEach((side, at) => {
        if (side !== null) expect(read.rect[at], `side ${at} of ${text}`).toBeCloseTo(side, 1);
      });
    }
  });

  it.each([
    [0, [320, 180]],
    [90, [320, 220]],
    [180, [280, 220]],
    [270, [280, 180]],
  ])('turns the letters of a text by %i, as a picture', async (rotation, [x, y]) => {
    // The first letter is full, and after it there is room.
    const place = { x: 300, y: 200, size: 40, rotation, color: '#ff0000' };
    const document = await written([note('text', { ...place, text: '██          →' })]);
    const [right, up] = rightOf(rotation);
    const far: [number, number] = [x + right * 90, y + up * 90];
    expect(await coloursIn(document, [[x, y], far])).toEqual([RED, WHITE]);
  });

  it('writes of a long line what is on the page, as sharp as a short one', async () => {
    const text = '█'.repeat(5_000);
    const place = { x: -50, y: 440, size: 20, color: '#ff0000' };
    const document = await written([note('text', { ...place, text })]);
    const [{ rect, contentsObj }] = await notesIn(document);
    expect(rect).toEqual([0, 440 - 27, 600, 440]);
    expect(contentsObj.str).toBe(text);
    expect(await coloursIn(document, [[300, 425]])).toEqual([RED]);
    expect(await pixelsOf([note('text', { ...place, text })])).toEqual([[3200, 144]]);
  });

  it('writes a text that is outside the page', async () => {
    const [stamp] = await notesIn(await written([note('text', { x: 5_000, text: '→' })]));
    expect(stamp.rect[0]).toBe(5_000);
  });
});

describe('writeNotes, the pictures', () => {
  it('writes each picture in its place, and says what it shows', async () => {
    const box = { page: 1, y: 100, width: 100, height: 50 };
    const document = await written([
      note('picture', { ...box, id: 'a', x: 100, data: pictureOf('#ff0000'), alt: 'A flag' }),
      note('picture', { ...box, id: 'b', x: 300, data: pictureOf('#0000ff'), rotation: 90 }),
    ]);
    expect((await notesIn(document)).map(({ subtype, rect }) => [subtype, rect])).toEqual([
      ['Stamp', [100, 100, 200, 150]],
      ['Stamp', [300, 100, 400, 150]],
    ]);
    expect(
      await coloursIn(document, [
        [150, 125],
        [350, 125],
        [250, 125],
      ]),
    ).toEqual([RED, [0, 0, 255], WHITE]);
    const tree = await (await document.getPage(1)).getStructTree();
    expect(JSON.stringify(tree)).toContain('A flag');
  });

  it.each([
    [0, [RED, BLUE, RED, BLUE]],
    [90, [BLUE, BLUE, RED, RED]],
    [180, [BLUE, RED, BLUE, RED]],
    [270, [RED, RED, BLUE, BLUE]],
  ])('turns a picture by %i, as the viewer does', async (rotation, colours) => {
    const box = { page: 1, x: 100, y: 100, width: 100, height: 100 };
    const document = await written([note('picture', { ...box, rotation, data: twoColours() })]);
    // From the top on the left, as one reads.
    const places: [number, number][] = [
      [110, 190],
      [190, 190],
      [110, 110],
      [190, 110],
    ];
    expect(await coloursIn(document, places)).toEqual(colours);
  });

  it('makes a picture as small as is useful, and as is possible', async () => {
    const picture = (width: number, height: number, members: object) =>
      note('picture', { page: 1, data: pictureOf('#ff0000', width, height), ...members });
    expect(
      await pixelsOf([
        picture(1_000, 500, { id: 'a', width: 72, height: 36 }),
        picture(100, 50, { id: 'b', width: 72, height: 36 }),
        picture(10_000, 10, { id: 'c', width: 9_000, height: 9 }),
        picture(5_000, 5_000, { id: 'd', width: 5_000, height: 5_000 }),
      ]),
    ).toEqual([
      [384, 192],
      [100, 50],
      [8_192, 8],
      [4_000, 4_000],
    ]);
  });

  it('makes them all smaller when they are too much together', async () => {
    const data = pictureOf('#ff0000', 4_000, 4_000);
    const box = { page: 1, width: 4_000, height: 4_000, data };
    const sizes = await pixelsOf(
      [1, 2, 3, 4, 5].map((id) => note('picture', { ...box, id: `${id}` })),
    );
    expect(sizes).toEqual(Array.from({ length: 5 }, () => [3_577, 3_577]));
  });

  it('does not open a picture that declares too many pixels', async () => {
    const warn = vi.fn();
    const decode = vi.spyOn(HTMLImageElement.prototype, 'decode');
    const bytes = Uint8Array.from(atob(pictureOf('#ff0000').split(',')[1]), (c) => c.charCodeAt(0));
    new DataView(bytes.buffer).setUint32(16, 100_000);
    new DataView(bytes.buffer).setUint32(20, 100_000);
    const data = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
    expect(await notesIn(await written([note('picture', { page: 1, data })], warn))).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    expect(decode).not.toHaveBeenCalled();
  });

  it('fails when there is no room for the picture of a text', async () => {
    const file = await openFile(PAGE);
    const text = note('text', { text: '→' });
    vi.spyOn(OffscreenCanvas.prototype, 'transferToImageBitmap').mockImplementation(() => {
      throw new Error('no room');
    });
    await expect(writeNotes(file, [text])).rejects.toMatchObject({ name: 'WjPdfError' });
  });

  it('leaves out a picture that cannot be read, and says so', async () => {
    const warn = vi.fn();
    const document = await written(
      [
        note('picture', { page: 1 }),
        note('picture', { page: 1, id: 'text', data: 'data:image/png;base64,SGVsbG8=' }),
        note('text'),
      ],
      warn,
    );
    expect((await notesIn(document)).map(({ subtype }) => subtype)).toEqual(['FreeText']);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
