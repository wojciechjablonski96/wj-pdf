import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred, type Deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';
import { Loader } from './loader';

const THREE = '/wj-test/three.pdf';
const FIFTY = '/wj-test/fifty.pdf';
const SMALL = '/wj-test/small.pdf';

const hosts: EngineHost[] = [];
let removeStyles: () => void;
/** What all the documents of pdf.js have: it does not export the class. */
let anyDocument: PDFDocumentProxy;

beforeAll(async () => {
  removeStyles = await addStyles();
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  const close = loader.load(SMALL);
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  anyDocument = Object.getPrototypeOf(state.status === 'ready' && state.document);
  close();
});

afterAll(() => removeStyles());

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  vi.restoreAllMocks();
});

function mounted(inputs: Partial<EngineInputs>): EngineHost {
  const host = new EngineHost();
  hosts.push(host);
  host.give(inputs);
  host.mount();
  return host;
}

const canvasOf = (host: EngineHost, page: number) => host.host(page)?.querySelector('canvas');

/** Waits for a finished drawing of a page. */
const drawn = (host: EngineHost, page: number, width: number) =>
  host.until(() => expect(canvasOf(host, page)?.width).toBe(Math.floor(width * devicePixelRatio)));

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

describe('Engine, drawing', () => {
  it('draws the mounted pages, and frees the others', async () => {
    const host = mounted({ src: FIFTY });
    await host.until(() => expect(host.engine.status()).toBe('ready'));
    const pages = host.engine.pages();
    await drawn(host, 1, 800);
    // All the pages have the size of the first one: no new layout when they arrive.
    expect(host.engine.pages()).toBe(pages);
    const first = canvasOf(host, 1)!;
    host.engine.goTo(20);
    await drawn(host, 20, 800);
    expect(canvasOf(host, 1)).toBeUndefined();
    expect(first.width).toBe(0);
  });

  it('draws a second document with the same zoom', async () => {
    const host = mounted({ src: FIFTY });
    await drawn(host, 1, 800);
    host.give({ src: SMALL });
    await drawn(host, 1, (595 * 96) / 72);
  });

  it('draws the first zoom of a second document at once', async () => {
    const host = mounted({ src: FIFTY });
    await drawn(host, 1, 800);
    host.give({ src: SMALL });
    await host.until(() => expect(host.engine.status()).toBe('ready'));
    host.give({ src: THREE, zoom: 0.5 });
    const widths = new Set<number>();
    await host.until(() => {
      widths.add(canvasOf(host, 2)?.width ?? 0);
      expect(canvasOf(host, 2)?.width).toBe(400 * devicePixelRatio);
    });
    expect([...widths].filter((width) => width > 0)).toHaveLength(1);
  });

  it('draws again a while after a zoom, and stretches the old drawing until then', async () => {
    const host = mounted({ src: FIFTY });
    await drawn(host, 1, 800);
    const start = performance.now();
    host.give({ zoom: 1.5 });
    host.sync();
    expect(canvasOf(host, 1)!.width).toBe(800 * devicePixelRatio);
    expect(canvasOf(host, 1)!.getBoundingClientRect().width).toBe(1200);
    await drawn(host, 1, 1200);
    expect(performance.now() - start).toBeGreaterThanOrEqual(149);
  });

  it('draws a viewer that was hidden from the start, when it is shown', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.scroller.style.display = 'none';
    host.give({ src: THREE, zoom: 'page-width' });
    host.mount();
    await host.until(() => expect(host.engine.status()).toBe('ready'));
    expect(host.engine.pages()).toEqual([]);
    expect(host.engine.effectiveZoom()).toBe(1);
    host.scroller.style.display = '';
    const widths = new Set<number>();
    await host.until(() => {
      widths.add(canvasOf(host, 1)?.width ?? 0);
      const missing = 953 * devicePixelRatio - (canvasOf(host, 1)?.width ?? 0);
      expect(Math.abs(missing)).toBeLessThan(2);
    });
    // Not first at the zoom of a viewer without a width.
    expect([...widths].filter((width) => width > 0)).toHaveLength(1);
  });

  it('draws the new document in the hosts that stay', async () => {
    const host = mounted({ src: FIFTY });
    await drawn(host, 1, 800);
    const element = host.host(1);
    host.give({ src: SMALL });
    // The watches run, but the component does not render.
    await vi.waitFor(() => {
      host.flush();
      expect(element?.querySelector('canvas')?.width).toBe(
        Math.floor(((595 * 96) / 72) * devicePixelRatio),
      );
    }, 20_000);
    expect(host.host(1)).toBe(element);
  });

  it('leaves empty the hosts past the end of a shorter document', async () => {
    const host = mounted({ src: FIFTY, page: 10 });
    await drawn(host, 10, 800);
    host.give({ src: THREE });
    await vi.waitFor(() => {
      host.flush();
      expect(host.engine.status()).toBe('ready');
    }, 20_000);
    await pause(100);
    host.flush();
    expect(canvasOf(host, 10)).toBeNull();
    expect(host.told('pageFailed')).toEqual([]);
  });

  it('draws a page that was painted before the engine is attached', async () => {
    const host = new EngineHost();
    hosts.push(host);
    const element = document.createElement('div');
    const stop = host.engine.paint(0, element);
    host.give({ src: THREE });
    host.mount();
    await host.until(() => expect(element.querySelector('canvas')?.width).toBeGreaterThan(0));
    stop();
    expect(element.childElementCount).toBe(0);
  });
});

describe('Engine, text', () => {
  const textOf = (host: EngineHost, page: number) => host.host(page)?.querySelector('.wj-pdf-text');

  it('has the size of the page, also right after a zoom, without a new reading', async () => {
    const host = mounted({ src: SMALL });
    await host.until(() => expect(textOf(host, 1)?.textContent).toBe('Page 1'));
    const text = textOf(host, 1)!;
    host.give({ zoom: 2 });
    host.sync();
    const page = host.host(1)!.getBoundingClientRect();
    const { width, height } = text.getBoundingClientRect();
    expect(width).toBeCloseTo(page.width, 0);
    expect(height).toBeCloseTo(page.height, 0);
    await drawn(host, 1, (595 * 2 * 96) / 72);
    expect(textOf(host, 1)).toBe(text);
  });

  it('goes away with its document', async () => {
    const host = mounted({ src: SMALL });
    await host.until(() => expect(textOf(host, 1)?.textContent).toBe('Page 1'));
    host.give({ src: null });
    host.flush();
    expect(textOf(host, 1)).toBeNull();
  });

  it('warns of one that cannot be read, and the page does not fail', async () => {
    const warn = vi.fn();
    const host = new EngineHost('/wj-test/pdfjs/', warn);
    hosts.push(host);
    const getPage = anyDocument.getPage;
    vi.spyOn(anyDocument, 'getPage').mockImplementation(async function (
      this: PDFDocumentProxy,
      page,
    ) {
      const proxy = await getPage.call(this, page);
      if (page === 2) {
        vi.spyOn(proxy, 'streamTextContent').mockImplementation(() => {
          throw new Error('no text //a.b/c.pdf?token=1');
        });
      }
      return proxy;
    });
    host.give({ src: SMALL });
    host.mount();
    await host.until(() =>
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        'The text of page 2 cannot be selected: Error: no text //a.b/c.pdf',
      ),
    );
    expect(host.told('pageFailed')).toEqual([]);
  });
});

describe('Engine, pages that fail', () => {
  it('tells of a page that fails, from 1, and goes on', async () => {
    const getPage = anyDocument.getPage;
    vi.spyOn(anyDocument, 'getPage').mockImplementation(function (this: PDFDocumentProxy, page) {
      return page === 2 ? Promise.reject(new Error('no page')) : getPage.call(this, page);
    });
    const host = mounted({ src: THREE });
    await drawn(host, 1, 800);
    expect(host.told('pageFailed')).toEqual([{ page: 2, cause: new Error('no page') }]);
  });

  it('does not tell the query of the address with the page', async () => {
    const getPage = anyDocument.getPage;
    vi.spyOn(anyDocument, 'getPage').mockImplementation(function (this: PDFDocumentProxy, page) {
      return page === 2
        ? Promise.reject(new Error('Failed: "https://a.b/c.pdf?token=s3cret"'))
        : getPage.call(this, page);
    });
    const host = mounted({ src: THREE });
    await drawn(host, 1, 800);
    expect(host.told('pageFailed')).toMatchObject([
      { page: 2, cause: { message: 'Failed: "https://a.b/c.pdf"' } },
    ]);
  });

  it('says nothing of the pages that wait when the document is closed', async () => {
    const waiting: Deferred<PDFPageProxy>[] = [];
    const host = mounted({ src: THREE });
    const getPage = anyDocument.getPage;
    vi.spyOn(anyDocument, 'getPage').mockImplementation(function (this: PDFDocumentProxy, page) {
      if (host.engine.status() !== 'ready') {
        return getPage.call(this, page);
      }
      const answer = deferred<PDFPageProxy>();
      waiting.push(answer);
      return answer.promise;
    });
    await host.until(() => expect(waiting.length).toBeGreaterThan(0));
    host.give({ src: null });
    waiting.forEach(({ reject }) => reject(new Error('closed')));
    await pause(20);
    host.sync();
    expect(host.told('pageFailed')).toEqual([]);
  });

  it('keeps the size of a page that was unmounted before it arrived', async () => {
    const getPage = anyDocument.getPage;
    const held: (() => void)[] = [];
    vi.spyOn(anyDocument, 'getPage').mockImplementation(async function (
      this: PDFDocumentProxy,
      page,
    ) {
      if (page === 2) {
        await new Promise<void>((resolve) => held.push(resolve));
      }
      return getPage.call(this, page);
    });
    const host = mounted({ src: SMALL });
    await host.until(() => expect(held).toHaveLength(1));
    const height = host.engine.contentHeight();
    host.scroller.style.display = 'none';
    await host.until(() => expect(host.engine.pages()).toEqual([]));
    host.sync();
    held.forEach((resolve) => resolve());
    await host.until(() => expect(host.engine.contentHeight()).toBeLessThan(height));
  });
});

it('Engine frees 500 pages, scrolled to the end and back', async () => {
  const seen = new Set<PDFPageProxy>();
  const getPage = anyDocument.getPage;
  vi.spyOn(anyDocument, 'getPage').mockImplementation(async function (
    this: PDFDocumentProxy,
    page,
  ) {
    const proxy = await getPage.call(this, page);
    seen.add(proxy);
    return proxy;
  });
  /** The pages for which pdf.js keeps operators. No public call tells it. */
  const openPages = () =>
    [...seen]
      .filter(
        (page) => (page as unknown as { _intentStates: Map<string, unknown> })._intentStates.size,
      )
      .map((page) => page.pageNumber)
      .sort((a, b) => a - b);
  const host = mounted({ src: '/wj-test/mixed.pdf' });
  const canvases = () => host.scroller.querySelectorAll('canvas').length;
  await host.until(() => {
    expect(canvases()).toBeGreaterThan(0);
    expect(openPages()).toEqual(host.engine.pages().map(({ index }) => index + 1));
    expect(canvases()).toBe(openPages().length);
  });
  const before = { canvases: canvases(), pages: openPages() };

  /** Scrolls until the browser goes no further: the height changes on the way. */
  const walk = async (step: number) => {
    let before: number;
    do {
      before = host.scroller.scrollTop;
      host.scroller.scrollTop += step;
      await frames(1);
      host.sync();
    } while (host.scroller.scrollTop !== before);
  };
  await walk(1500);
  expect(host.told('pageChanged').at(-1)).toBe(500);
  await walk(-1500);
  expect(host.told('pageChanged').at(-1)).toBe(1);
  expect(seen.size).toBeGreaterThan(400);
  await host.until(() => expect({ canvases: canvases(), pages: openPages() }).toEqual(before));
  expect(host.told('pageFailed')).toEqual([]);
});
