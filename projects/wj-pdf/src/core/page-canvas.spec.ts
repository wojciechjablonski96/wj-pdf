import {
  GlobalWorkerOptions,
  type PageViewport,
  type PDFDocumentProxy,
  type PDFPageProxy,
  type RenderTask,
} from 'pdfjs-dist';

import { Loader } from './loader';
import { MAX_CANVAS_PIXELS, PageCanvas, type PageCanvasOptions } from './page-canvas';
import { RenderQueue } from './render-queue';

const HEAVY = '/wj-test/heavy.pdf';
const SMALL = '/wj-test/small.pdf';
const RANGES = '/wj-test/ranges.pdf';

const NativeWorker = globalThis.Worker;
let renderWorker: Worker | null = null;
let parsingWorker: Worker | null = null;

/** Keeps the workers at hand, to break them. */
class ObservedWorker extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    if (String(url).includes('renderer')) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- the test needs the instance
      renderWorker = this;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- the test needs the instance
      parsingWorker = this;
    }
  }
}

let host: HTMLElement;
let failed: ReturnType<typeof vi.fn<(cause: unknown) => void>>;
/** Every canvas made by the class under test. */
let made: HTMLCanvasElement[];
const cleanUps: (() => void)[] = [];

beforeEach(() => {
  globalThis.Worker = ObservedWorker;
  host = document.body.appendChild(document.createElement('div'));
  host.style.width = '400px';
  host.style.height = '300px';
  failed = vi.fn();
  made = [];
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((name: string) => {
    const element = create(name);
    if (element instanceof HTMLCanvasElement) {
      made.push(element);
    }
    return element;
  });
});

afterEach(() => {
  cleanUps.splice(0).forEach((run) => run());
  vi.restoreAllMocks();
  host.remove();
  globalThis.Worker = NativeWorker;
  GlobalWorkerOptions.workerSrc = '';
  GlobalWorkerOptions.rendererSrc = '';
  renderWorker = null;
  parsingWorker = null;
});

async function open(source: string, inWorker = true): Promise<PDFDocumentProxy> {
  const loader = new Loader({ assets: '/wj-test/eager-pdfjs/', renderWorker: inWorker });
  cleanUps.push(loader.load(source));
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status !== 'ready') {
    throw new Error('not open');
  }
  return state.document;
}

function canvasOf(
  page: PDFPageProxy,
  options: Partial<PageCanvasOptions> = {},
  queue = new RenderQueue(() => 0),
): PageCanvas {
  const canvas = new PageCanvas(host, page, queue, { kind: 'page', failed, ...options });
  cleanUps.unshift(() => canvas.destroy());
  return canvas;
}

function shown(): HTMLCanvasElement | null {
  expect(host.childElementCount).toBeLessThanOrEqual(1);
  return host.querySelector('canvas');
}

/** The part of the pixels that are not white, in a grid of points. */
function ink(canvas: HTMLCanvasElement): number {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
  let dark = 0;
  for (let at = 0; at < data.length; at += 4) {
    dark += data[at] + data[at + 1] + data[at + 2] < 700 ? 1 : 0;
  }
  return dark / (width * height);
}

/** Waits also for the slow drawings of a slow machine. */
const until = (check: () => void) => vi.waitFor(check, 20_000);

/** Waits for a finished drawing with this width. */
async function drawn(width: number): Promise<HTMLCanvasElement> {
  await until(() => expect(shown()?.width).toBe(width));
  return shown()!;
}

/** Waits until a canvas comes into the host, or goes. */
function change(): Promise<void> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      observer.disconnect();
      resolve();
    });
    observer.observe(host, { childList: true });
  });
}

const frames = (count: number) =>
  Array.from({ length: count }).reduce<Promise<unknown>>(
    (before) => before.then(() => new Promise(requestAnimationFrame)),
    Promise.resolve(),
  );

/** Follows a page: how many of its drawings ended, and how each was cancelled. */
function spyOnRender(page: PDFPageProxy) {
  const render = page.render.bind(page);
  const tasks: { ended: boolean; cancelled: boolean; canvas: HTMLCanvasElement }[] = [];
  vi.spyOn(page, 'render').mockImplementation((parameters) => {
    const task = render(parameters);
    const seen = { ended: false, cancelled: false, canvas: parameters.canvas! };
    tasks.push(seen);
    task.promise.then(
      () => (seen.ended = true),
      () => (seen.cancelled = true),
    );
    return task;
  });
  return tasks;
}

/** A drawing of pdf.js with this end. */
function taskThat(promise: Promise<void>, isWorkerRendering = false): RenderTask {
  return { promise, isWorkerRendering, cancel: () => undefined } as RenderTask;
}

describe('PageCanvas', () => {
  it('fills its host with a drawing of the size asked for', async () => {
    const page = await (await open(SMALL)).getPage(2);
    canvasOf(page).draw(0.5);
    // 842 by 595 points, at half of 96 pixels an inch.
    const canvas = await drawn(561);
    expect(canvas.height).toBe(396);
    expect(canvas.getBoundingClientRect()).toMatchObject({ width: 400, height: 300 });
    expect(failed).not.toHaveBeenCalled();
  });

  it('keeps the old drawing until the new one is finished', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const canvas = canvasOf(page);
    canvas.draw(0.5);
    const old = await drawn(396);
    await frames(5);
    const tasks = spyOnRender(page);
    const replaced = change();
    canvas.draw(1);
    expect(shown()).toBe(old);
    await replaced;
    expect(tasks[0].ended).toBe(true);
    expect(shown()!.width).toBe(793);
    expect(ink(shown()!)).toBeGreaterThan(0);
    expect(old.width).toBe(0);
  });

  it('does not draw again what it has, or what is on its way', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const tasks = spyOnRender(page);
    const canvas = canvasOf(page);
    canvas.draw(0.5);
    canvas.draw(0.5);
    await until(() => expect(tasks[0]?.ended).toBe(true));
    await frames(2);
    canvas.draw(0.5);
    canvas.draw(1);
    canvas.draw(0.5);
    await frames(5);
    expect(tasks.length).toBe(1);
    expect(shown()?.width).toBe(396);
  });

  it('goes on with a running drawing when the same one is asked for', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const tasks = spyOnRender(page);
    const canvas = canvasOf(page);
    const appeared = change();
    canvas.draw(1);
    await appeared;
    canvas.draw(1);
    await until(() => expect(tasks[0].ended).toBe(true));
    await frames(2);
    expect(tasks.length).toBe(1);
  });

  it('takes its turn in the queue of the viewer', async () => {
    const pdf = await open(SMALL);
    const queue = new RenderQueue(() => 1);
    const order: string[] = [];
    const ask = async (number: number, kind: PageCanvasOptions['kind']) => {
      const page = await pdf.getPage(number);
      const render = page.render.bind(page);
      vi.spyOn(page, 'render').mockImplementation((parameters) => {
        const task = render(parameters);
        order.push(`${kind} ${number}`);
        void task.promise.then(() => order.push('end'));
        return task;
      });
      return new PageCanvas(document.createElement('div'), page, queue, { kind, failed });
    };
    // Another proxy of the same page would be the same object: the thumbnail is of a third page.
    const canvases = [await ask(3, 'thumbnail'), await ask(1, 'page'), await ask(2, 'page')];
    canvases.forEach((canvas) => {
      canvas.draw(0.5);
      cleanUps.unshift(() => canvas.destroy());
    });
    await until(() => expect(order.length).toBe(6));
    expect(order).toEqual(['page 2', 'end', 'page 1', 'end', 'thumbnail 3', 'end']);
  });

  it('draws a page above the limit smaller, and once for all larger zooms', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const tasks = spyOnRender(page);
    const canvas = canvasOf(page, { maxPixels: 100_000 });
    canvas.draw(4);
    await until(() => expect(tasks[0]?.ended).toBe(true));
    await frames(2);
    const { width, height } = shown()!;
    expect(width * height).toBeLessThanOrEqual(100_000);
    expect(width * height).toBeGreaterThan(99_000);
    expect(width / height).toBeCloseTo(595 / 842, 2);
    canvas.draw(8);
    await frames(5);
    expect(tasks.length).toBe(1);
  });

  it('has no side longer than a browser can draw', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const longPage = (scale = 1) => ({ width: 100 * scale, height: 14_400 * scale });
    vi.spyOn(page, 'getViewport').mockImplementation(
      (parameters) => longPage(parameters?.scale) as PageViewport,
    );
    const render = vi.spyOn(page, 'render').mockImplementation(() => taskThat(Promise.resolve()));
    canvasOf(page).draw(3);
    await until(() => expect(render).toHaveBeenCalled());
    const { width, height } = render.mock.calls[0][0].canvas!;
    expect(height).toBeLessThanOrEqual(32_767);
    expect(height).toBeGreaterThan(32_700);
    expect(height / width).toBeCloseTo(144, 0);
  });

  it('has a limit of 16 megapixels', async () => {
    const page = await (await open(SMALL)).getPage(1);
    canvasOf(page).draw(10);
    await until(() => expect(shown()).not.toBeNull());
    const { width, height } = shown()!;
    expect(MAX_CANVAS_PIXELS).toBe(16_000_000);
    expect(width * height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    expect(width * height).toBeGreaterThan(MAX_CANVAS_PIXELS * 0.99);
  });

  it('shows a drawing of the render worker before it is finished', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const tasks = spyOnRender(page);
    const appeared = change();
    canvasOf(page).draw(1);
    await appeared;
    expect(tasks[0].ended).toBe(false);
    await until(() => expect(tasks[0].ended).toBe(true));
  });

  it.each([
    ['without a render worker', false],
    ['when the render worker does not start', true],
  ])('shows it only when finished %s', async (_, inWorker) => {
    if (inWorker) {
      GlobalWorkerOptions.rendererSrc = '/wj-test/none.mjs';
    }
    const page = await (await open(HEAVY, inWorker)).getPage(1);
    const tasks = spyOnRender(page);
    const appeared = change();
    canvasOf(page).draw(1);
    await appeared;
    expect(tasks[0].ended).toBe(true);
    expect(ink(shown()!)).toBeGreaterThan(0.5);
  });

  it('draws again on the main thread when the render worker breaks', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const tasks = spyOnRender(page);
    const appeared = change();
    canvasOf(page).draw(1);
    await appeared;
    renderWorker!.dispatchEvent(new ErrorEvent('error', { message: 'out of memory' }));
    await until(() => expect(tasks[1]?.ended).toBe(true));
    await frames(1);
    expect(shown()).toBe(tasks[1].canvas);
    expect(ink(shown()!)).toBeGreaterThan(0.5);
    expect(tasks[0].canvas.width).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  });

  it('goes under what else is in the host, also when it is drawn again', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const other = host.appendChild(document.createElement('p'));
    const canvas = canvasOf(page);
    const widths = async (width: number) => {
      await until(() => expect(host.querySelector('canvas')?.width).toBe(width));
      expect([...host.children].map(({ tagName }) => tagName)).toEqual(['CANVAS', 'P']);
    };
    canvas.draw(0.5);
    await widths(396);
    canvas.draw(1);
    await widths(793);
    expect(host.lastElementChild).toBe(other);
  });

  it('tells when a drawing is in view, and not when it was cancelled', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const ended = vi.fn(() => expect(shown()?.width).toBe(561));
    const canvas = canvasOf(page, { ended });
    const appeared = change();
    canvas.draw(1);
    await appeared;
    canvas.draw(0.5);
    await until(() => expect(ended).toHaveBeenCalledOnce());
    await frames(5);
    expect(ended).toHaveBeenCalledOnce();
  });

  it('keeps an unfinished first drawing in view when the zoom changes', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const canvas = canvasOf(page);
    const appeared = change();
    canvas.draw(1);
    await appeared;
    const unfinished = shown()!;
    canvas.draw(0.5);
    expect(shown()).toBe(unfinished);
    expect(unfinished.width).toBe(1122);
    await drawn(561);
    expect(unfinished.width).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  });
});

describe('PageCanvas, the layers of the file', () => {
  it('draws again at the same size when other layers of the file are shown', async () => {
    const pdf = await open(SMALL);
    const page = await pdf.getPage(1);
    const render = vi.spyOn(page, 'render');
    const config = vi.fn((intent: 'display' | 'print') => pdf.getOptionalContentConfig({ intent }));
    const canvas = canvasOf(page);
    canvas.draw(1);
    await until(() => expect(shown()).not.toBeNull());

    canvas.draw(1, { key: '5R', config });
    canvas.draw(1, { key: '5R', config });
    await until(() => expect(config).toHaveBeenCalledExactlyOnceWith('display'));
    await render.mock.results.at(-1)!.value.promise;
    await frames(2);
    canvas.draw(1, { key: '5R', config });
    await frames(5);
    expect(render).toHaveBeenCalledTimes(2);

    canvas.draw(1);
    await until(() => expect(render).toHaveBeenCalledTimes(3));
    expect(render.mock.lastCall![0].optionalContentConfigPromise).toBeUndefined();
  });
});

describe('PageCanvas, in view', () => {
  it('tells when it has a drawing in view, from its first frame, and when it has none', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const tasks = spyOnRender(page);
    const told: { isInView: boolean; isThere: boolean }[] = [];
    const inView = (isInView: boolean) => told.push({ isInView, isThere: shown() !== null });
    const canvas = canvasOf(page, { inView });
    canvas.draw(0.5);
    await until(() => expect(told).toEqual([{ isInView: true, isThere: true }]));
    expect(tasks[0].ended).toBe(false);
    await drawn(561);
    canvas.destroy();
    expect(told.at(-1)).toEqual({ isInView: false, isThere: false });
  });
});

describe('PageCanvas, failure', () => {
  it.each([
    ['', false, 1],
    [', after a second attempt in the render worker', true, 2],
  ])('tells of a page that cannot be drawn%s', async (_, isWorkerRendering, attempts) => {
    const page = await (await open(SMALL)).getPage(1);
    const cause = new Error('broken');
    const render = vi
      .spyOn(page, 'render')
      .mockImplementation(() => taskThat(Promise.reject(cause), isWorkerRendering));
    const ended = vi.fn(() => expect(failed).toHaveBeenCalledOnce());
    const canvas = canvasOf(page, { ended });
    canvas.draw(1);
    await until(() => expect(failed).toHaveBeenCalledExactlyOnceWith(cause));
    expect(ended).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledTimes(attempts);
    expect(shown()).toBeNull();
    expect(made.map(({ width }) => width)).toEqual(Array.from({ length: attempts }, () => 0));
    render.mockRestore();
    canvas.draw(1);
    await drawn(793);
  });

  it('asks nothing of a document that was closed while the page waited', async () => {
    const queue = new RenderQueue(() => 0);
    const page = await (await open(SMALL)).getPage(1);
    const render = vi.spyOn(page, 'render');
    let endOther = () => undefined as void;
    const other = new Promise<void>((resolve) => (endOther = resolve));
    const cancel = () => undefined;
    queue.add({ kind: 'page', index: 0, start: () => ({ promise: other, cancel }) });
    canvasOf(page, {}, queue).draw(1);
    cleanUps.at(-1)!();
    await until(() => expect(page.destroyed).toBe(true));
    const next = vi.fn(() => ({ promise: Promise.resolve(), cancel }));
    queue.add({ kind: 'thumbnail', index: 0, start: next });
    endOther();
    await until(() => expect(next).toHaveBeenCalled());
    expect(render).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it('keeps the old drawing when the new one fails', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const canvas = canvasOf(page);
    canvas.draw(0.5);
    const old = await drawn(396);
    await frames(2);
    vi.spyOn(page, 'render').mockImplementation(() =>
      taskThat(Promise.reject(new Error('broken'))),
    );
    canvas.draw(1);
    await until(() => expect(failed).toHaveBeenCalledOnce());
    expect(shown()).toBe(old);
    expect(old.width).toBe(396);
  });

  it.each([true, false])(
    'is not a failure when the document closes, render worker: %s',
    async (inWorker) => {
      const queue = new RenderQueue(() => 0);
      const page = await (await open(HEAVY, inWorker)).getPage(1);
      const closeDocument = cleanUps.at(-1)!;
      const tasks = spyOnRender(page);
      const ended = vi.fn();
      const canvas = canvasOf(page, { ended }, queue);
      const appeared = change();
      canvas.draw(1);
      await until(() => expect(tasks.length).toBe(1));
      await (inWorker ? appeared : frames(3));
      closeDocument();
      await until(() => expect(tasks[0].cancelled).toBe(true));
      // Neither the queue nor a page asked for too late is stuck.
      canvas.draw(0.5);
      const next = vi.fn(() => ({ promise: Promise.resolve(), cancel: () => undefined }));
      queue.add({ kind: 'thumbnail', index: 0, start: next });
      await until(() => expect(next).toHaveBeenCalled());
      expect(tasks.length).toBe(1);
      expect(failed).not.toHaveBeenCalled();
      expect(ended).not.toHaveBeenCalled();
      expect(made.filter(({ width }) => width > 0)).toEqual([]);
    },
  );
});

describe('PageCanvas, time limit', () => {
  /** A drawing that never ends by itself. */
  function endless(isWorkerRendering: boolean): RenderTask {
    let cancel: () => void = () => undefined;
    const promise = new Promise<void>((_, reject) => {
      cancel = () => reject(new Error('cancelled'));
    });
    return { promise, isWorkerRendering, cancel } as RenderTask;
  }

  const LATE = expect.objectContaining({ message: expect.stringContaining('0.5 seconds') });

  it.each([true, false])('gives up, and tries only once, render worker: %s', async (inWorker) => {
    const page = await (await open(SMALL)).getPage(1);
    const render = vi.spyOn(page, 'render').mockImplementation(() => endless(inWorker));
    canvasOf(page, { timeLimit: 500 }).draw(1);
    await until(() => expect(failed).toHaveBeenCalledExactlyOnceWith(LATE));
    expect(render).toHaveBeenCalledOnce();
    expect(made.map(({ width }) => width)).toEqual([0]);
  });

  it('does not prevent another drawing of the page', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const canvas = canvasOf(page, { timeLimit: 5000 });
    vi.spyOn(page, 'render').mockImplementationOnce(() => endless(true));
    canvas.draw(1);
    await until(() => expect(failed).toHaveBeenCalledOnce());
    canvas.draw(1);
    await drawn(793);
  });

  it('stops counting when the drawing is finished, or cancelled', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const counting = () => {
      const [on, off] = [added, removed].map(({ mock }) =>
        mock.calls.filter(([type]) => type === 'visibilitychange').map(([, listener]) => listener),
      );
      return {
        started: on.length,
        running: on.filter((listener) => !off.includes(listener)).length,
      };
    };
    const canvas = canvasOf(await (await open(SMALL)).getPage(1));
    canvas.draw(1);
    await drawn(793);
    await until(() => expect(counting()).toEqual({ started: 1, running: 0 }));
    canvas.draw(2);
    await until(() => expect(counting().started).toBe(2));
    canvas.destroy();
    await until(() => expect(counting()).toEqual({ started: 2, running: 0 }));
    expect(failed).not.toHaveBeenCalled();
  });

  it('goes on to the next page after the connection was lost', async () => {
    const pdf = await open(RANGES);
    const queue = new RenderQueue(() => 0);
    canvasOf(await pdf.getPage(1), {}, queue).draw(0.1);
    await drawn(112);
    canvasOf(await pdf.getPage(2), { timeLimit: 500 }, queue).draw(0.1);
    await until(() => expect(failed).toHaveBeenCalledOnce());
    failed.mockClear();
    // The part it shares with page 2 was lost, and pdf.js does not ask for it again.
    canvasOf(await pdf.getPage(3), { timeLimit: 500 }, queue).draw(0.1);
    const next = vi.fn(() => ({ promise: Promise.resolve(), cancel: () => undefined }));
    queue.add({ kind: 'thumbnail', index: 0, start: next });
    await until(() => expect(next).toHaveBeenCalled());
    expect(failed).toHaveBeenCalledExactlyOnceWith(LATE);
  });

  it('ends the drawing of a document whose parsing worker died', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    parsingWorker!.terminate();
    canvasOf(page, { timeLimit: 500 }).draw(1);
    await until(() => expect(failed).toHaveBeenCalledExactlyOnceWith(LATE));
    expect(shown()).toBeNull();
  });
});

describe('PageCanvas releases every canvas', () => {
  async function allReleased(): Promise<void> {
    await frames(5);
    expect(host.childElementCount).toBe(0);
    expect(made.filter(({ width }) => width > 0)).toEqual([]);
    expect(failed).not.toHaveBeenCalled();
  }

  it('of a finished page, and what pdf.js keeps of it', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const cleanup = vi.spyOn(page, 'cleanup');
    const canvas = canvasOf(page);
    canvas.draw(0.5);
    await drawn(396);
    canvas.destroy();
    expect(cleanup).toHaveBeenCalledOnce();
    await allReleased();
  });

  it('of a page that waits', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const canvas = canvasOf(page);
    canvas.draw(0.5);
    canvas.destroy();
    await allReleased();
    expect(made).toEqual([]);
  });

  it.each([true, false])('of a page being drawn, render worker: %s', async (inWorker) => {
    const page = await (await open(HEAVY, inWorker)).getPage(1);
    const tasks = spyOnRender(page);
    const canvas = canvasOf(page);
    const appeared = change();
    canvas.draw(1);
    await until(() => expect(tasks.length).toBe(1));
    // In the middle of the drawing: at its first frame, or after some slices.
    await (inWorker ? appeared : frames(3));
    expect(tasks[0].ended).toBe(false);
    canvas.destroy();
    await allReleased();
    expect(tasks[0].cancelled).toBe(true);
  });

  it('of a cancelled redraw', async () => {
    const page = await (await open(HEAVY)).getPage(1);
    const tasks = spyOnRender(page);
    const canvas = canvasOf(page);
    canvas.draw(0.1);
    await until(() => expect(tasks[0]?.ended).toBe(true));
    await frames(1);
    canvas.draw(1);
    await until(() => expect(tasks.length).toBe(2));
    canvas.destroy();
    await allReleased();
    expect(tasks[1].ended).toBe(false);
  });
});
