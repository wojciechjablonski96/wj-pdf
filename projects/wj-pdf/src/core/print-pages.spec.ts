import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { savedNote } from '../../testing/note-samples';
import { closeFiles, openFile } from '../../testing/open-file';
import { emptyPages, layeredPage } from '../../testing/raw-pdf';
import { AS_IN_FILE } from './file-layers';
import type { ReadyState } from './loader';
import type { WjPdfNote } from './note-types';
import { printPages, type PrintPagesOptions } from './print-pages';
import type { Sheet } from './print-sheets';
import { RenderQueue } from './render-queue';

const PAGES = emptyPages([
  [600, 450],
  [300, 600],
  [600, 450],
]);

/** A black square of 100 points, 50 from the left and from the top of a page of 600 by 450. */
const square = (page: number) =>
  savedNote('drawing', {
    id: `on ${page}`,
    page,
    color: '#000000',
    thickness: 100,
    lines: [[100, 350, 101, 350]],
  }) as WjPdfNote;

let file: ReadyState;
let queue: RenderQueue;
let stop: AbortController;
let sheets: Sheet[];
let failed: [number, unknown][];

beforeEach(async () => {
  file = await openFile(PAGES);
  queue = new RenderQueue(() => 0);
  stop = new AbortController();
  sheets = [];
  failed = [];
});

afterEach(() => {
  closeFiles();
  vi.restoreAllMocks();
});

const REASON = new Error('Nobody wants it');

const print = (options: Partial<PrintPagesOptions> = {}) =>
  printPages({
    file,
    pages: [1, 2, 3],
    resolution: 96,
    notes: [],
    layers: AS_IN_FILE,
    queue,
    stopped: stop.signal,
    keep: async (sheet) => void sheets.push(sheet),
    failed: (page, cause) => failed.push([page, cause]),
    ...options,
  });

/** The pixels of the picture of a sheet: its size, and the colour at a point. */
async function look({ picture }: Sheet) {
  const bitmap = await createImageBitmap(picture);
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d')!;
  context.drawImage(bitmap, 0, 0);
  return {
    width,
    height,
    at: (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data],
  };
}

const WHITE = [255, 255, 255, 255];
const isDark = ([red, , , alpha]: number[]) => red < 128 && alpha === 255;

/** Another drawing in place of that of pdf.js, for one page and as many times as there are here. */
async function drawAs(page: number, ...tasks: (() => Partial<RenderTask>)[]) {
  const proxy = await file.document.getPage(page);
  const render = vi.spyOn(proxy, 'render');
  tasks.forEach((task) => render.mockImplementationOnce(() => task() as RenderTask));
  return render;
}

/** A drawing that only ends when it is cancelled. */
function endless(): Partial<RenderTask> {
  let end: (cause: unknown) => void;
  const promise = new Promise<void>((_, reject) => (end = reject));
  return { promise, isWorkerRendering: false, cancel: () => end(new Error('cancelled')) };
}

const broken = (isWorkerRendering: boolean) => () => ({
  promise: Promise.reject(new Error('It broke')),
  isWorkerRendering,
  cancel: () => undefined,
});

describe('printPages', () => {
  it('makes a picture of each page, in the order that was asked', async () => {
    await print({ pages: [2, 1], resolution: 144 });
    expect(sheets.map(({ width, height }) => [width, height])).toEqual([
      [400, 800],
      [800, 600],
    ]);
    const [first, second] = await Promise.all(sheets.map(look));
    expect([first.width, first.height]).toEqual([600, 1200]);
    expect([second.width, second.height]).toEqual([1200, 900]);
    expect(first.at(10, 10)).toEqual(WHITE);
  });

  it('draws the page as the file turns it', async () => {
    file = await openFile(emptyPages([[600, 450]], '/Rotate 90'));
    await print({ pages: [1] });
    expect([sheets[0].width, sheets[0].height]).toEqual([600, 800]);
  });

  it('has the layers of the paper, or those that somebody chose', async () => {
    const [color, isPrinted] = ['0 0 0', false];
    file = await openFile(layeredPage([{ color }, { color, isPrinted }]));
    const config = async (intent: 'display' | 'print') => {
      const chosen = await file.document.getOptionalContentConfig({ intent });
      chosen.setVisibility('5R', false, false);
      chosen.setVisibility('6R', true, false);
      return chosen;
    };

    await print({ pages: [1] });
    await print({ pages: [1], layers: { key: '5R', config } });

    const [first, second] = await Promise.all(sheets.map(look));
    expect([isDark(first.at(60, 60)), isDark(first.at(200, 60))]).toEqual([true, false]);
    expect([isDark(second.at(60, 60)), isDark(second.at(200, 60))]).toEqual([false, true]);
  });

  it('draws each note on its page only, and leaves none in the document', async () => {
    await print({ notes: [square(1), square(3)], pages: [1, 2] });
    const [first, second] = await Promise.all(sheets.map(look));
    expect(isDark(first.at(133, 133))).toBe(true);
    expect(second.at(133, 133)).toEqual(WHITE);
    expect(file.document.annotationStorage.size).toBe(0);
  });

  it('carries to pdf.js only the notes of the page that it draws', async () => {
    const render = vi.spyOn(await file.document.getPage(3), 'render');
    await print({ notes: [square(1), square(3)], pages: [1, 3] });
    const { serializable } = render.mock.calls[0][0].printAnnotationStorage!;
    // The types of pdf.js know only the empty one.
    const { map } = serializable as unknown as { map: Map<string, unknown> };
    expect([...map.values()]).toEqual([expect.objectContaining({ pageIndex: 2 })]);
  });

  it('draws the next page when the sheet is in its place', async () => {
    const place = deferred<void>();
    const keep = vi.fn(() => place.promise);
    const render = vi.spyOn(await file.document.getPage(2), 'render');
    const result = print({ keep, pages: [1, 2] });
    await vi.waitFor(() => expect(keep).toHaveBeenCalledTimes(1));
    // Long enough to ask for the page, copy the notes and get its turn.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(render).not.toHaveBeenCalled();
    place.resolve();
    await result;
    expect(keep).toHaveBeenCalledTimes(2);
  });

  it('draws again a sheet that was interrupted for a page', async () => {
    const render = await drawAs(1, endless);
    const result = print({ pages: [1] });
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    const page = vi.fn(() => ({ promise: Promise.resolve(), cancel: () => undefined }));
    queue.add({ kind: 'page', index: 0, start: page });
    await result;
    expect(sheets).toHaveLength(1);
    expect(page).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(2);
    expect(failed).toEqual([]);
  });

  it('tries again when the render worker breaks', async () => {
    const render = await drawAs(1, broken(true));
    await print({ pages: [1] });
    expect(sheets).toHaveLength(1);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('frees the memory of its canvas at the end', async () => {
    const render = vi.spyOn(await file.document.getPage(1), 'render');
    await print({ pages: [1] });
    const { width, height } = render.mock.calls[0][0].canvas!;
    expect([width, height]).toEqual([0, 0]);
  });
});

describe('printPages, when something goes wrong', () => {
  it('fails, and says which page', async () => {
    await drawAs(2, broken(false));
    await expect(print()).rejects.toThrow('It broke');
    expect(failed).toEqual([[2, expect.objectContaining({ message: 'It broke' })]]);
    expect(sheets).toHaveLength(1);
  });

  it('fails when a page is too slow to be drawn', async () => {
    await drawAs(1, endless);
    await expect(print({ timeLimit: 50 })).rejects.toThrow(
      'The page was not drawn in 0.05 seconds.',
    );
    expect(failed).toHaveLength(1);
  });

  it('fails when a page never arrives', async () => {
    const never = new Promise<PDFPageProxy>(() => undefined);
    vi.spyOn(file.document, 'getPage').mockReturnValue(never);
    await expect(print({ timeLimit: 50 })).rejects.toMatchObject({
      kind: 'network',
      message: 'The page did not arrive in 0.05 seconds.',
    });
    expect(failed).toHaveLength(1);
  });

  it('fails when the browser has no room for the picture', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(null));
    await expect(print({ pages: [1] })).rejects.toThrow('The browser could not make the picture');
    expect(failed).toHaveLength(1);
  });
});

it('printPages fails when the sheet has no place, which is not the fault of the page', async () => {
  const keep = () => Promise.reject(new Error('No place'));
  await expect(print({ keep })).rejects.toThrow('No place');
  expect(failed).toEqual([]);
});

describe('printPages, stopped', () => {
  it('ends when it is stopped before', async () => {
    stop.abort(REASON);
    await expect(print()).rejects.toBe(REASON);
    expect(sheets).toEqual([]);
  });

  it('ends when it is stopped between two pages', async () => {
    const keep = async (sheet: Sheet) => {
      sheets.push(sheet);
      stop.abort(REASON);
    };
    await expect(print({ keep })).rejects.toBe(REASON);
    expect(sheets).toHaveLength(1);
  });

  it('ends when it is stopped in a drawing, and leaves the queue free', async () => {
    const render = await drawAs(1, endless);
    const result = print();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    stop.abort(REASON);
    await expect(result).rejects.toBe(REASON);
    expect(failed).toEqual([]);
    const next = vi.fn(() => ({ promise: Promise.resolve(), cancel: () => undefined }));
    queue.add({ kind: 'thumbnail', index: 0, start: next });
    await vi.waitFor(() => expect(next).toHaveBeenCalled());
  });

  it('ends when it is stopped while a page is on its way', async () => {
    const never = new Promise<PDFPageProxy>(() => undefined);
    vi.spyOn(file.document, 'getPage').mockReturnValue(never);
    const result = print();
    await vi.waitFor(() => expect(file.document.getPage).toHaveBeenCalled());
    stop.abort(REASON);
    await expect(result).rejects.toBe(REASON);
    expect(failed).toEqual([]);
  });
});
