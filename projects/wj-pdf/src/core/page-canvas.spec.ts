import { GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';

import { Loader } from './loader';
import { MAX_CANVAS_PIXELS, PageCanvas, type PageCanvasOptions } from './page-canvas';
import { RenderQueue } from './render-queue';

const HEAVY = '/wj-test/heavy.pdf';
const SMALL = '/wj-test/small.pdf';

const NativeWorker = globalThis.Worker;
let renderWorker: Worker | null = null;

/** Keeps the render worker at hand, to break it. */
class ObservedWorker extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    if (String(url).includes('renderer')) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- the test needs the instance
      renderWorker = this;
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

function canvasOf(page: PDFPageProxy, options: Partial<PageCanvasOptions> = {}): PageCanvas {
  const queue = new RenderQueue(() => 0);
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

/** Waits for a finished drawing with this width. */
async function drawn(width: number): Promise<HTMLCanvasElement> {
  await vi.waitFor(() => expect(shown()?.width).toBe(width), 20_000);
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
    await vi.waitFor(() => expect(tasks[0]?.ended).toBe(true));
    await frames(2);
    canvas.draw(0.5);
    canvas.draw(1);
    canvas.draw(0.5);
    await frames(5);
    expect(tasks.length).toBe(1);
    expect(shown()?.width).toBe(396);
  });

  it('draws a page above the limit smaller, and once for all larger zooms', async () => {
    const page = await (await open(SMALL)).getPage(1);
    const tasks = spyOnRender(page);
    const canvas = canvasOf(page, { maxPixels: 100_000 });
    canvas.draw(4);
    await vi.waitFor(() => expect(tasks[0]?.ended).toBe(true));
    await frames(2);
    const { width, height } = shown()!;
    expect(width * height).toBeLessThanOrEqual(100_000);
    expect(width * height).toBeGreaterThan(99_000);
    expect(width / height).toBeCloseTo(595 / 842, 2);
    canvas.draw(8);
    await frames(5);
    expect(tasks.length).toBe(1);
  });

  it('has a limit of 16 megapixels', async () => {
    const page = await (await open(SMALL)).getPage(1);
    canvasOf(page).draw(10);
    await vi.waitFor(() => expect(shown()).not.toBeNull(), 20_000);
    const { width, height } = shown()!;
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
    await vi.waitFor(() => expect(tasks[0].ended).toBe(true), 20_000);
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
    await vi.waitFor(() => expect(tasks[1]?.ended).toBe(true), 20_000);
    await frames(1);
    expect(shown()).toBe(tasks[1].canvas);
    expect(ink(shown()!)).toBeGreaterThan(0.5);
    expect(tasks[0].canvas.width).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  });

  it('tells of a page that cannot be drawn, and keeps nothing of it', async () => {
    const page = await (await open(SMALL, false)).getPage(1);
    const cause = new Error('broken');
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw cause;
    });
    canvasOf(page).draw(1);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledExactlyOnceWith(cause));
    expect(shown()).toBeNull();
    expect(made.map(({ width }) => width)).toEqual([0]);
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

  describe('releases every canvas', () => {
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
      canvas.draw(1);
      await vi.waitFor(() => expect(tasks.length).toBe(1));
      await frames(3);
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
      await vi.waitFor(() => expect(tasks[0]?.ended).toBe(true), 20_000);
      await frames(1);
      canvas.draw(1);
      await vi.waitFor(() => expect(tasks.length).toBe(2));
      canvas.destroy();
      await allReleased();
      expect(tasks[1].ended).toBe(false);
    });
  });
});
