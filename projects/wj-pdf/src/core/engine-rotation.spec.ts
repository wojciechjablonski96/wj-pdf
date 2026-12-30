import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';
import type { WjPdfRotation } from './rotation';

/** Pages of 800 by 600. */
const THREE = '/wj-test/three.pdf';
const FIFTY = '/wj-test/fifty.pdf';
/** Three pages, A4: the second one is landscape. */
const SMALL = '/wj-test/small.pdf';
/** The space above each page, and after the last one. */
const SPACE = 16;
/** The sides of an A4 page in CSS pixels. */
const SHORT = (595 * 96) / 72;
const LONG = (842 * 96) / 72;

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  hosts.splice(0).forEach((host) => host.unmount());
});

function mounted(inputs: Partial<EngineInputs> = {}): EngineHost {
  const host = new EngineHost();
  hosts.push(host);
  host.give(inputs);
  host.mount();
  return host;
}

const ready = (host: EngineHost) => host.until(() => expect(host.engine.status()).toBe('ready'));

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = mounted({ src: FIFTY, ...inputs });
  await ready(host);
  await settled(host);
  return host;
}

const canvasOf = (host: EngineHost, page = 1) => host.host(page)?.querySelector('canvas');
const drawn = (host: EngineHost, page = 1) =>
  host.until(() => expect(canvasOf(host, page)?.width).toBeGreaterThan(0));
const heightOf = (...heights: number[]) =>
  heights.reduce((sum, height) => sum + SPACE + height, SPACE);
const isHigh = (host: EngineHost, ...heights: number[]) =>
  expect(host.engine.contentHeight()).toBeCloseTo(heightOf(...heights), 1);

describe('Engine, the values of the rotation', () => {
  it.each([
    [0, 0],
    [90, 90],
    [180, 180],
    [270, 270],
    [360, 0],
    [450, 90],
    [-90, 270],
    [-360, 0],
    [45, 0],
    [Number.NaN, 0],
    [Infinity, 0],
    [undefined, 0],
  ])('takes %s for %i', async (given, rotation) => {
    const host = mounted({ rotation: given as WjPdfRotation });
    expect(host.engine.rotation()).toBe(rotation);
  });

  it('is only of the app, and stays when the document changes', async () => {
    const host = await opened({ rotation: 90 });
    host.give({ src: THREE });
    await host.until(() => expect(host.engine.pageCount()).toBe(3));
    expect(host.engine.rotation()).toBe(90);
    isHigh(host, 800, 800, 800);
  });
});

describe('Engine, a turned page', () => {
  it.each([
    [0, 'left', 'top'],
    [90, 'right', 'top'],
    [180, 'right', 'bottom'],
    [270, 'left', 'bottom'],
  ] as const)('is turned by %i clockwise, and fills its host', async (rotation, side, end) => {
    const host = await opened({ src: SMALL, rotation, zoom: 0.7 });
    for (const page of [1, 2]) {
      await drawn(host, page);
      const box = host.host(page)!.getBoundingClientRect();
      const isLandscape = (page === 2) !== (rotation % 180 === 90);
      expect(box.width).toBeCloseTo((isLandscape ? LONG : SHORT) * 0.7, 0);
      expect(box.height).toBeCloseTo((isLandscape ? SHORT : LONG) * 0.7, 0);
      const drawing = canvasOf(host, page)!.getBoundingClientRect();
      for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
        expect(Math.abs(drawing[edge] - box[edge])).toBeLessThan(0.5);
      }
      // The corner at the start of the page, as the file gives it.
      const corner = document.createElement('i');
      corner.style.cssText = 'position: absolute; top: 0; left: 0; width: 10px; height: 10px';
      canvasOf(host, page)!.parentElement!.append(corner);
      const start = corner.getBoundingClientRect();
      expect(Math.abs(start[side] - box[side])).toBeLessThan(0.5);
      expect(Math.abs(start[end] - box[end])).toBeLessThan(0.5);
    }
  });

  it('keeps its drawing at a turn', async () => {
    const host = await opened({ src: SMALL });
    await drawn(host);
    const canvas = canvasOf(host)!;
    const { width, height } = canvas;
    host.give({ rotation: 90 });
    await settled(host);
    await new Promise((resolve) => setTimeout(resolve, 300));
    host.sync();
    expect(canvasOf(host)).toBe(canvas);
    expect([canvas.width, canvas.height]).toEqual([width, height]);
  });

  it('fills the width of the window as it is seen', async () => {
    const host = await opened({ zoom: 'page-width' });
    const width = host.scroller.clientWidth - 2 * SPACE;
    expect(host.engine.effectiveZoom()).toBeCloseTo(width / 800, 5);
    host.give({ rotation: 90 });
    expect(host.engine.effectiveZoom()).toBeCloseTo(width / 600, 5);
  });
});

describe('Engine, a page of another size', () => {
  const sizes = {
    0: [LONG, SHORT, LONG],
    90: [SHORT, LONG, SHORT],
    180: [LONG, SHORT, LONG],
    270: [SHORT, LONG, SHORT],
  };

  it.each([90, 180, 270] as const)('has its size when it arrives turned by %i', async (turn) => {
    const host = await opened({ src: SMALL, rotation: turn });
    await host.until(() => isHigh(host, ...sizes[turn]));
    host.give({ rotation: 0 });
    isHigh(host, ...sizes[0]);
  });

  it('has its size after each turn', async () => {
    const host = await opened({ src: SMALL });
    await host.until(() => isHigh(host, ...sizes[0]));
    for (const rotation of [90, 180, 270, 0] as const) {
      host.give({ rotation });
      isHigh(host, ...sizes[rotation]);
    }
  });

  it('has its size when it arrives after a turn', async () => {
    const host = mounted({ src: SMALL });
    // Without a render: no page is asked yet.
    await vi.waitFor(() => expect(documentOf(host)).not.toBeNull(), 10_000);
    const pdf = documentOf(host)!;
    const late = await pdf.getPage(2);
    const answer = deferred<PDFPageProxy>();
    const getPage = pdf.getPage.bind(pdf);
    vi.spyOn(pdf, 'getPage').mockImplementation((page) =>
      page === 2 ? answer.promise : getPage(page),
    );
    await settled(host);
    isHigh(host, LONG, LONG, LONG);
    host.give({ rotation: 90 });
    isHigh(host, SHORT, SHORT, SHORT);
    answer.resolve(late);
    await host.until(() => isHigh(host, ...sizes[90]));
  });
});

describe('Engine, the place at a turn', () => {
  it('is the same page and the same part of its height', async () => {
    const host = await opened();
    host.engine.goTo(20, 0.37);
    await settled(host);
    const before = host.scroller.scrollTop;
    for (const [rotation, height] of [
      [90, 800],
      [180, 600],
      [270, 800],
      [0, 600],
    ] as const) {
      host.give({ rotation });
      await settled(host);
      const top = 19 * (height + SPACE) + 0.37 * height;
      expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(2);
    }
    expect(host.scroller.scrollTop).toBe(before);
    expect(host.told('pageChanged')).toEqual([20]);
  });

  it('is the page that the app gives with it', async () => {
    const host = await opened({ page: 5 });
    host.give({ rotation: 90, page: 9 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(8 * (800 + SPACE));
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('is the start of a document that the app gives with it', async () => {
    const host = await opened({ page: 5 });
    host.give({ rotation: 270, src: THREE });
    await host.until(() => expect(host.engine.pageCount()).toBe(3));
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
    expect(host.told('pageChanged')).toEqual([1]);
  });
});

/** The document of the engine, which nobody sees outside. */
function documentOf(host: EngineHost): PDFDocumentProxy | null {
  return (host.engine as unknown as { document(): PDFDocumentProxy | null }).document();
}
