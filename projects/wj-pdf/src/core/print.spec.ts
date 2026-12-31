import { deferred } from '../../testing/deferred';
import { WjPdfError } from './errors';
import { AS_IN_FILE, type LayersLook } from './file-layers';
import {
  pagesToPrint,
  Print,
  printResolution,
  printsNotes,
  type WjPdfPrinted,
  type WjPdfPrintOptions,
} from './print';
import type { prepareSheets } from './print-pages';
import { RenderQueue } from './render-queue';

describe('the options of a print', () => {
  it('are decided one by one, by the first that says something', () => {
    const choices = [
      undefined,
      { pages: [2] },
      null,
      { pages: [1], resolution: 100, notes: false },
    ];
    expect(pagesToPrint(3, choices)).toEqual([2]);
    expect(printResolution(choices)).toBe(100);
    expect(printsNotes(choices)).toBe(false);
  });

  it('are all the pages, with the notes, at 150 dots', () => {
    expect(pagesToPrint(3, [])).toEqual([1, 2, 3]);
    expect(printResolution([])).toBe(150);
    expect(printsNotes([])).toBe(true);
  });

  it('keep the order of the pages, and only those that exist, once', () => {
    const pages = [3, 0, 1, 3, -1, 1.5, Number.NaN, 4];
    expect(pagesToPrint(3, [{ pages }])).toEqual([3, 1]);
  });

  it.each([
    [10, 72],
    [5000, 300],
    [Number.POSITIVE_INFINITY, 300],
    [Number.NaN, 150],
  ])('turn a resolution of %s into %s', (resolution, used) => {
    expect(printResolution([{ resolution }])).toBe(used);
  });

  it('skip a resolution that is not a number', () => {
    expect(printResolution([{ resolution: Number.NaN }, { resolution: 200 }])).toBe(200);
  });

  it('skip a null, as an app without types may give', () => {
    const empty = { pages: null, resolution: null, notes: null } as unknown as WjPdfPrintOptions;
    const choices = [empty, { pages: [2], resolution: 200, notes: false }];
    expect(pagesToPrint(3, choices)).toEqual([2]);
    expect(printResolution(choices)).toBe(200);
    expect(printsNotes(choices)).toBe(false);
  });
});

type SheetsOptions = Parameters<typeof prepareSheets>[0];

let closing: AbortController;
let file: SheetsOptions['file'];
/** What the test does in place of the drawing. */
let draw: (options: SheetsOptions) => Promise<void>;
let printed: WjPdfPrinted[];
let openWindow: ReturnType<typeof vi.fn<(closed: AbortSignal) => void>>;
let dispose: ReturnType<typeof vi.fn<() => void>>;
let print: Print;

const printWith = (load: () => Promise<unknown>) =>
  new Print({
    queue: new RenderQueue(() => 0),
    printed: (event) => printed.push(event),
    failed: () => undefined,
    load: load as () => Promise<typeof import('./print-pages')>,
  });

const start = (pages = [1, 2], layers = Promise.resolve(AS_IN_FILE)) =>
  print.start(file, { pages, resolution: 150, notes: [], layers });

beforeEach(() => {
  closing = new AbortController();
  file = { closed: closing.signal } as SheetsOptions['file'];
  draw = async ({ done }) => done(1);
  printed = [];
  openWindow = vi.fn();
  dispose = vi.fn();
  print = printWith(async () => ({
    prepareSheets: async (options: SheetsOptions) => {
      await draw(options);
      return { print: openWindow, dispose };
    },
  }));
});

afterEach(() => vi.restoreAllMocks());

/** A print whose drawing waits for the test. */
function startSlowly() {
  const drawing = deferred<void>();
  const seen: SheetsOptions[] = [];
  draw = (options) => {
    seen.push(options);
    return drawing.promise;
  };
  return { drawing, seen, result: start() };
}

describe('Print', () => {
  it('tells how many pages are ready, and that none is before the window opens', async () => {
    const seen: unknown[] = [print.printing()];
    draw = async ({ done }) => {
      seen.push(print.printing());
      done(1);
      seen.push(print.printing());
    };
    openWindow.mockImplementation(() => seen.push(print.printing()));
    expect(await start()).toBe(true);
    expect(seen).toEqual([null, { done: 0, total: 2 }, { done: 1, total: 2 }, null]);
    expect(printed).toEqual([{ pages: [1, 2] }]);
    expect(openWindow).toHaveBeenCalledExactlyOnceWith(closing.signal);
    expect(dispose).not.toHaveBeenCalled();
  });

  it('waits for the layers of the file', async () => {
    const layers = deferred<LayersLook>();
    const drawn: LayersLook[] = [];
    draw = async (options) => void drawn.push(options.layers);
    const result = start([1], layers.promise);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(drawn).toEqual([]);

    layers.resolve({ key: '5R' });

    expect(await result).toBe(true);
    expect(drawn).toEqual([{ key: '5R' }]);
  });

  it('prints nothing without pages', async () => {
    expect(await start([])).toBe(false);
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('refuses another one until the window has been asked for', async () => {
    const { drawing, result } = startSlowly();
    expect(await start()).toBe(false);
    let last: Promise<boolean> | undefined;
    openWindow.mockImplementationOnce(() => (last = start()));
    drawing.resolve();
    expect(await result).toBe(true);
    expect(await last).toBe(false);
    expect(await start()).toBe(true);
  });

  it('opens the window in a hidden tab, where nothing is drawn', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(0);
    expect(await start()).toBe(true);
  });
});

describe('Print, stopped', () => {
  it.each([
    ['by the app', () => print.cancel()],
    ['by the end of the document', () => closing.abort()],
  ])('ends at once %s', async (_, stop) => {
    const { drawing, seen, result } = startSlowly();
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    stop();
    expect(seen[0].stopped.aborted).toBe(true);
    expect(print.printing()).toBeNull();
    // What comes late says nothing.
    seen[0].done(2);
    expect(print.printing()).toBeNull();
    drawing.reject(new Error('Stopped'));
    expect(await result).toBe(false);
    expect(printed).toEqual([]);
  });

  it('gives the sheets back when it is stopped at the very end', async () => {
    draw = async () => print.cancel();
    expect(await start()).toBe(false);
    expect(dispose).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('gives them back also just before the window', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => {
      print.cancel();
      return 0;
    });
    expect(await start()).toBe(false);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('lets another one begin at once, and does not touch it', async () => {
    const first = startSlowly();
    await vi.waitFor(() => expect(first.seen).toHaveLength(1));
    print.cancel();
    const second = startSlowly();
    first.drawing.reject(new Error('Stopped'));
    expect(await first.result).toBe(false);
    expect(print.printing()).toEqual({ done: 0, total: 2 });
    second.drawing.resolve();
    expect(await second.result).toBe(true);
  });

  it('does not wait for the code of the print', async () => {
    print = printWith(() => new Promise(() => undefined));
    const result = start();
    print.cancel();
    expect(await result).toBe(false);
  });

  it('does nothing without a print', () => {
    expect(() => print.cancel()).not.toThrow();
  });
});

describe('Print, failed', () => {
  it('says that the code of the print did not arrive', async () => {
    print = printWith(() => Promise.reject(new TypeError('No file')));
    await expect(start()).rejects.toMatchObject({ kind: 'network', message: 'No file' });
    expect(print.printing()).toBeNull();
  });

  it('fails with an error of ours, and can begin again', async () => {
    const good = draw;
    draw = () => Promise.reject(new Error('It broke'));
    await expect(start()).rejects.toBeInstanceOf(WjPdfError);
    expect(print.printing()).toBeNull();
    draw = good;
    expect(await start()).toBe(true);
  });
});
