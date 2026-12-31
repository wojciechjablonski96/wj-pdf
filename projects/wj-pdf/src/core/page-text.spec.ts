import type { PDFDocumentProxy } from 'pdfjs-dist';

import { textPages } from '../../testing/raw-pdf';
import { Loader } from './loader';
import { placeOf, readPage, textOf, type PagePart } from './page-text';
import { pageViewport } from './page-viewport';

const never = new AbortController().signal;
let close: () => void = () => undefined;

afterEach(() => close());

async function opened(data: Uint8Array): Promise<PDFDocumentProxy> {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  close = loader.load(data);
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status !== 'ready') {
    throw new Error('The document is not open');
  }
  return state.document;
}

/** The place of a part of the text, in a turned page. */
async function placed(line: readonly [string, string], part: string, rotation = 0, more = '') {
  const read = await readPage(await opened(textPages([[line]], more)), 0, never);
  const start = textOf(read).indexOf(part);
  const viewport = pageViewport(read.page, 1, rotation as 0);
  return placeOf(read, { start, end: start + part.length }, viewport);
}

const rounded = (part: PagePart | null) =>
  part && [part.left, part.right, part.top, part.bottom].map((side) => Math.round(side * 100));

describe('placeOf', () => {
  // Ten equal letters, each of 0.6 of the size: 30 points wide and 10 % of the page all together.
  const LINE = ['0000011111', '10 0 0 10 60 600'] as const;

  it.each([
    [0, [15, 19, 24, 25]],
    [90, [75, 76, 15, 19]],
    [180, [81, 85, 75, 76]],
    [270, [24, 25, 81, 85]],
  ])('finds a part of a line in a page turned by %i', async (rotation, sides) => {
    expect(rounded(await placed(LINE, '11111', rotation))).toEqual(sides);
  });

  it('knows the turn that the file gives', async () => {
    expect(rounded(await placed(LINE, '11111', 0, '/Rotate 90'))).toEqual([75, 76, 15, 19]);
  });

  it('finds a text that goes upwards', async () => {
    // From 200 points of height on.
    const sides = rounded(await placed(['0000011111', '0 10 -10 0 60 200'], '11111'))!;
    expect(sides).toEqual([8, 10, 68, 72]);
  });

  it.each([
    ['is out of the page', [10, 0, 0, 10, -100, 600], [0, 0, 24, 25]],
    ['has no numbers', [10, 0, 0, 10, NaN, 600], null],
    ['has no size', [0, 0, 0, 0, 60, 600], [10, 10, 25, 25]],
  ])('takes a text that %s', async (_, transform, sides) => {
    const { page } = await readPage(await opened(textPages([[]])), 0, never);
    const piece = {
      str: 'text',
      dir: 'ltr',
      transform,
      width: 50,
      height: 10,
      fontName: '',
      hasEOL: false,
    };
    const part = placeOf({ pieces: [piece] }, { start: 0, end: 4 }, pageViewport(page, 1, 0));
    expect(rounded(part)).toEqual(sides);
  });

  it('gives nothing for a text that is not there', async () => {
    const read = await readPage(await opened(textPages([[]])), 0, never);
    expect(textOf(read)).toBe('');
    expect(placeOf(read, { start: 3, end: 5 }, pageViewport(read.page, 1, 0))).toBeNull();
  });
});

describe('readPage', () => {
  it('reads the pieces of a page, without the marks of the file', async () => {
    const [text, after] = ['One', 'Two'].map((str) => ({ str, hasEOL: false }));
    const mark = { type: 'beginMarkedContentProps', id: 'p1R_mc0', tag: 'P' };
    const parts = [[mark, text], [{ type: 'endMarkedContent' }], [after]];
    const document = await opened(textPages([[]]));
    const page = await document.getPage(1);
    const stream = vi.spyOn(page, 'streamTextContent').mockReturnValue(
      new ReadableStream({
        start: (controller) => {
          parts.forEach((items) => controller.enqueue({ items, styles: {}, lang: null }));
          controller.close();
        },
      }),
    );
    expect(textOf(await readPage(document, 0, never))).toBe('OneTwo');
    expect(stream).toHaveBeenCalledWith({ includeMarkedContent: true });
  });

  it('stops when the signal says so', async () => {
    const document = await opened(textPages([[]]));
    vi.spyOn(document, 'getPage').mockReturnValue(new Promise(() => undefined));
    const stop = new AbortController();
    const reading = readPage(document, 0, stop.signal);
    stop.abort(new Error('Enough.'));
    await expect(reading).rejects.toThrow('Enough.');
    await expect(readPage(document, 0, stop.signal)).rejects.toThrow('Enough.');
  });
});
