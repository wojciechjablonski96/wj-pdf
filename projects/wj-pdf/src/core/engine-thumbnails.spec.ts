import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';

/** Fifty pages of 800 by 600. */
const FIFTY = '/wj-test/fifty.pdf';
/** Three pages, A4: the second one is landscape. */
const SMALL = '/wj-test/small.pdf';
/** The sides of an A4 page in CSS pixels. */
const SHORT = (595 * 96) / 72;
const LONG = (842 * 96) / 72;
const WAITING = 'wj-pdf-thumbnail';
const FAILED = 'wj-pdf-thumbnail-failed';

const warned = vi.fn<(message: string) => void>();
const hosts: EngineHost[] = [];
const papers: HTMLElement[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  hosts.splice(0).forEach((host) => host.unmount());
  papers.splice(0).forEach((paper) => paper.remove());
  warned.mockReset();
});

function created(inputs: Partial<EngineInputs> = {}): EngineHost {
  const host = new EngineHost(undefined, warned);
  hosts.push(host);
  host.give({ src: FIFTY, ...inputs });
  return host;
}

const ready = (host: EngineHost) => host.until(() => expect(host.engine.status()).toBe('ready'));

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = created(inputs);
  host.mount();
  await ready(host);
  return host;
}

/** An element of the app, as high as an A4 page of that width. */
function paperOf(width = 100, height = Math.round((width * LONG) / SHORT)): HTMLElement {
  const paper = document.body.appendChild(document.createElement('div'));
  papers.push(paper);
  resize(paper, width, height);
  return paper;
}

function resize({ style }: HTMLElement, width: number, height: number): void {
  Object.assign(style, { width: `${width}px`, height: `${height}px` });
}

const canvasOf = (paper: HTMLElement) => paper.querySelector('canvas');
const drawn = (host: EngineHost, paper: HTMLElement) =>
  host.until(() => expect(canvasOf(paper)?.width).toBeGreaterThan(0));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** More than the pauses of a thumbnail. */
async function settled(host: EngineHost): Promise<void> {
  await pause(300);
  host.sync();
  await frames(2);
}

const documentOf = (host: EngineHost) =>
  (host.engine as unknown as { document(): PDFDocumentProxy }).document();

/** Whether there is ink in a part of the drawing, in sixteenths of its sides. */
function hasInk(canvas: HTMLCanvasElement, x: number, y: number): boolean {
  const [w, h] = [canvas.width >> 4, canvas.height >> 4];
  const { data } = canvas.getContext('2d')!.getImageData(x * w, y * h, w, h);
  return data.some((value, i) => i % 4 !== 3 && value < 128);
}

/** Where the middle of the drawing and its sides are on the screen, from the corner of the paper. */
function placeOf(paper: HTMLElement) {
  const [outer, inner] = [paper, canvasOf(paper)!].map((element) =>
    element.getBoundingClientRect(),
  );
  return {
    x: inner.left + inner.width / 2 - outer.left,
    y: inner.top + inner.height / 2 - outer.top,
    width: inner.width,
    height: inner.height,
  };
}

describe('Engine, the size of a page', () => {
  it('is that of page 1 until the page arrives, and turns', async () => {
    const host = created({ src: SMALL });
    expect(host.engine.pageSize(1)).toBeNull();
    host.scroller.style.display = 'none';
    host.mount();
    await ready(host);
    const { engine } = host;
    expect(engine.pageSize(2)!.width).toBeCloseTo(SHORT, 1);
    await drawn(host, thumbnail(host, 2));
    expect(engine.pageSize(2)!.width).toBeCloseTo(LONG, 1);
    expect(engine.pageSize(2)!.height).toBeCloseTo(SHORT, 1);
    expect(engine.pageSize(2)).toBe(engine.pageSize(2));
    host.give({ rotation: 90 });
    expect(engine.pageSize(2)!.width).toBeCloseTo(SHORT, 1);
    expect(engine.pageSize(1)!.width).toBeCloseTo(LONG, 1);
  });

  it.each([0, -1, 4, 1.5, Number.NaN])('is null for page %s', async (page) => {
    const host = await opened({ src: SMALL });
    expect(host.engine.pageSize(page)).toBeNull();
  });
});

function thumbnail(host: EngineHost, page: number, paper = paperOf()): HTMLElement {
  host.engine.drawThumbnail(page, paper);
  return paper;
}

describe('Engine, a thumbnail', () => {
  it('fills its paper, at double the size, and is not for a screen reader', async () => {
    const host = await opened();
    const paper = thumbnail(host, 30);
    await drawn(host, paper);
    expect(canvasOf(paper)!.width).toBe(Math.floor(200 * devicePixelRatio));
    expect(placeOf(paper)).toMatchObject({ x: expect.closeTo(50, 0), y: expect.closeTo(71, 0) });
    expect(placeOf(paper).width).toBeCloseTo(100, 0);
    expect(canvasOf(paper)!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(paper.textContent).toBe('');
    expect(host.told('pageFailed')).toEqual([]);
  });

  it('is all in a paper of another shape, in the middle', async () => {
    const host = await opened({ src: SMALL });
    const paper = thumbnail(host, 2);
    await drawn(host, paper);
    const { x, y, width, height } = placeOf(paper);
    expect([x, y, width]).toEqual([50, 71, 100].map((value) => expect.closeTo(value, 0)));
    expect(height).toBeCloseTo((100 * SHORT) / LONG, 0);
  });

  it('turns with the document, at once', async () => {
    const host = await opened();
    const paper = thumbnail(host, 30);
    await drawn(host, paper);
    const before = canvasOf(paper);
    resize(paper, 141, 100);
    host.give({ rotation: 90 });
    host.sync();
    await frames(2);
    expect(canvasOf(paper)).toBe(before);
    expect(placeOf(paper).width).toBeCloseTo(75, 0);
    expect(placeOf(paper).height).toBeCloseTo(100, 0);
    expect(before!.parentElement!.style.transform).toContain('rotate(90deg)');
  });

  it('is drawn again when its paper grows, with the old drawing in view, and not when it shrinks', async () => {
    const host = await opened();
    const paper = thumbnail(host, 30);
    await drawn(host, paper);
    const before = canvasOf(paper);
    resize(paper, 50, 71);
    await settled(host);
    expect(canvasOf(paper)).toBe(before);
    expect(placeOf(paper).width).toBeCloseTo(50, 0);
    resize(paper, 200, 283);
    await frames(2);
    expect(canvasOf(paper)).toBe(before);
    expect(placeOf(paper).width).toBeCloseTo(200, 0);
    await host.until(() => expect(canvasOf(paper)!.width).toBe(Math.floor(400 * devicePixelRatio)));
  });

  it('has a limit of a megapixel', async () => {
    const host = await opened();
    const paper = thumbnail(host, 30, paperOf(900));
    await drawn(host, paper);
    const { width, height } = canvasOf(paper)!;
    expect(width * height).toBeLessThanOrEqual(1_000_000);
    expect(width * height).toBeGreaterThan(990_000);
  });

  it('is of the right page', async () => {
    const host = await opened({ src: SMALL });
    const [first, second] = [thumbnail(host, 1), thumbnail(host, 2)];
    await drawn(host, first);
    await drawn(host, second);
    const parts = Array.from({ length: 256 }, (_, i) => [i % 16, i >> 4] as const);
    const inkOf = (paper: HTMLElement) =>
      parts.map(([x, y]) => hasInk(canvasOf(paper)!, x, y)).join();
    expect(inkOf(first)).toContain('true');
    expect(inkOf(first)).not.toBe(inkOf(second));
  });
});

describe('Engine, when a thumbnail asks for its page', () => {
  it('asks for nothing without a size, and draws when it has one', async () => {
    const host = await opened();
    const getPage = vi.spyOn(documentOf(host), 'getPage');
    const paper = thumbnail(host, 30, paperOf(0, 0));
    await settled(host);
    expect(getPage).not.toHaveBeenCalledWith(30);
    resize(paper, 100, 141);
    await drawn(host, paper);
  });

  it('asks for nothing when it only passes by', async () => {
    const host = await opened();
    const getPage = vi.spyOn(documentOf(host), 'getPage');
    const stop = host.engine.drawThumbnail(30, paperOf());
    await pause(50);
    stop();
    await settled(host);
    expect(getPage).not.toHaveBeenCalledWith(30);
  });

  it.each([0, 51, 1.5, Number.NaN])('leaves the paper of page %s empty', async (page) => {
    const host = await opened();
    const paper = paperOf();
    const stop = host.engine.drawThumbnail(page, paper);
    await settled(host);
    expect(paper.childElementCount).toBe(0);
    expect(warned).not.toHaveBeenCalled();
    stop();
    stop();
  });

  it('leaves nothing when it is stopped, also while its page is on its way', async () => {
    const host = await opened();
    const paper = paperOf();
    const stop = host.engine.drawThumbnail(30, paper);
    await drawn(host, paper);
    const canvas = canvasOf(paper)!;
    stop();
    stop();
    expect([canvas.width, paper.childElementCount, paper.className]).toEqual([0, 0, '']);

    const page = await documentOf(host).getPage(31);
    const { promise, resolve } = deferred<PDFPageProxy>();
    const getPage = vi.spyOn(documentOf(host), 'getPage').mockReturnValue(promise);
    const stopNext = host.engine.drawThumbnail(31, paper);
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledWith(31));
    stopNext();
    resolve(page);
    await settled(host);
    expect(paper.childElementCount).toBe(0);
  });

  it('gives its place to the pages, and is drawn after them', async () => {
    const host = await opened();
    const page = await documentOf(host).getPage(30);
    const { promise, reject } = deferred<void>();
    // It never ends by itself.
    const task = { promise, cancel: vi.fn(() => reject(new Error('cancelled'))) };
    const render = vi.spyOn(page, 'render').mockReturnValueOnce(task as unknown as RenderTask);
    const paper = thumbnail(host, 30);
    await host.until(() => expect(render).toHaveBeenCalledTimes(1));
    host.engine.goTo(20);
    await host.until(() => expect(host.host(20)?.querySelector('canvas')).toBeTruthy());
    expect(task.cancel).toHaveBeenCalled();
    await drawn(host, paper);
    expect(render).toHaveBeenCalledTimes(2);
    expect(warned).not.toHaveBeenCalled();
  });

  it('leaves the queue when it is hidden, and comes back', async () => {
    const host = await opened();
    const page = await documentOf(host).getPage(30);
    const { promise, reject } = deferred<void>();
    const task = { promise, cancel: vi.fn(() => reject(new Error('cancelled'))) };
    const render = vi.spyOn(page, 'render').mockReturnValueOnce(task as unknown as RenderTask);
    const paper = thumbnail(host, 30);
    await host.until(() => expect(render).toHaveBeenCalledTimes(1));
    paper.style.display = 'none';
    await host.until(() => expect(task.cancel).toHaveBeenCalled());
    await settled(host);
    expect(render).toHaveBeenCalledTimes(1);
    paper.style.display = 'block';
    await drawn(host, paper);
  });

  it('leaves the place of its paper to the app', async () => {
    const host = await opened();
    const paper = paperOf();
    const style = document.head.appendChild(document.createElement('style'));
    papers.push(style);
    style.textContent = '.own-paper { position: absolute; }';
    document.head.prepend(style);
    paper.classList.add('own-paper');
    host.engine.drawThumbnail(30, paper);
    expect(getComputedStyle(paper).position).toBe('absolute');
  });

  it('does nothing where there is no browser', async () => {
    const host = await opened();
    vi.stubGlobal('ResizeObserver', undefined);
    const paper = paperOf();
    const stop = host.engine.drawThumbnail(30, paper);
    stop();
    expect(paper.className).toBe('');
  });
});

describe('Engine, thumbnails through the documents', () => {
  it('waits for the first document, and follows to the next one', async () => {
    const host = created({ src: null });
    const [first, last] = [thumbnail(host, 1), thumbnail(host, 50)];
    host.mount();
    await settled(host);
    expect(first.childElementCount).toBe(0);
    host.give({ src: FIFTY });
    await drawn(host, last);
    host.give({ src: SMALL });
    host.sync();
    expect([first, last].map(({ childElementCount }) => childElementCount)).toEqual([0, 0]);
    await drawn(host, first);
    await settled(host);
    expect(last.childElementCount).toBe(0);
    host.give({ src: null });
    host.sync();
    expect(first.childElementCount).toBe(0);
    expect(warned).not.toHaveBeenCalled();
  });

  it('comes back with its viewer, and does nothing without it', async () => {
    const host = await opened();
    const paper = thumbnail(host, 30);
    await drawn(host, paper);
    host.unmount();
    expect(paper.childElementCount).toBe(0);
    resize(paper, 200, 283);
    await pause(300);
    expect(paper.childElementCount).toBe(0);
    host.mount();
    await drawn(host, paper);
  });

  it('throws away the page of a document that was closed', async () => {
    const host = await opened();
    const document = documentOf(host);
    const page = await document.getPage(30);
    const { promise, resolve } = deferred<PDFPageProxy>();
    const getPage = vi.spyOn(document, 'getPage').mockReturnValue(promise);
    const paper = thumbnail(host, 30);
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledWith(30));
    host.give({ src: null });
    resolve(page);
    await settled(host);
    expect(paper.childElementCount).toBe(0);
    expect(warned).not.toHaveBeenCalled();
  });
});

describe('Engine, a thumbnail that fails', () => {
  it('says so once, and does not ask again until another document', async () => {
    const host = await opened();
    const getPage = vi.spyOn(documentOf(host), 'getPage').mockRejectedValue(new Error('no page'));
    const paper = thumbnail(host, 30);
    await host.until(() => expect(paper.className).toBe(`${WAITING} ${FAILED}`));
    const next = thumbnail(host, 30);
    resize(paper, 200, 283);
    await settled(host);
    expect(next.className).toBe(`${WAITING} ${FAILED}`);
    expect(getPage.mock.calls.filter(([page]) => page === 30)).toHaveLength(1);
    expect(warned.mock.calls).toEqual([
      ['The thumbnail of page 30 cannot be drawn: Error: no page'],
    ]);
    expect(host.told('pageFailed')).toEqual([]);
    host.give({ src: SMALL });
    host.sync();
    expect(paper.className).toBe(WAITING);
  });

  it('leaves the drawing of another one of the same page', async () => {
    const host = await opened();
    const page = await documentOf(host).getPage(30);
    const good = thumbnail(host, 30);
    await drawn(host, good);
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    const bad = thumbnail(host, 30);
    await host.until(() => expect(bad.className).toContain(FAILED));
    resize(good, 200, 283);
    await settled(host);
    expect(good.className).toBe(WAITING);
    expect(canvasOf(good)).not.toBeNull();
    expect(warned).toHaveBeenCalledTimes(1);
  });

  it('is empty when its drawing fails', async () => {
    const host = await opened();
    const page = await documentOf(host).getPage(30);
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    const paper = thumbnail(host, 30);
    await host.until(() => expect(paper.className).toContain(FAILED));
    expect(paper.childElementCount).toBe(0);
    expect(warned).toHaveBeenCalledTimes(1);
  });
});

describe('Engine, what pdf.js keeps of the page of a thumbnail', () => {
  it('goes when it is drawn, if the viewer does not have the page', async () => {
    const host = await opened();
    const page = await documentOf(host).getPage(30);
    const cleanup = vi.spyOn(page, 'cleanup');
    await drawn(host, thumbnail(host, 30));
    expect(cleanup).toHaveBeenCalled();
  });

  it('stays while the viewer has the page', async () => {
    const host = await opened();
    await host.until(() => expect(host.host(1)?.querySelector('canvas')).not.toBeNull());
    const page = await documentOf(host).getPage(1);
    const cleanup = vi.spyOn(page, 'cleanup');
    const paper = paperOf();
    const stop = host.engine.drawThumbnail(1, paper);
    await drawn(host, paper);
    stop();
    expect(cleanup).not.toHaveBeenCalled();
    host.engine.goTo(40);
    host.sync();
    expect(cleanup).toHaveBeenCalled();
  });
});
