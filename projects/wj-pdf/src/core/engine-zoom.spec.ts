import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { emptyPages } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';

/** Pages of 800 by 600, with 16 pixels above each. */
const THREE = '/wj-test/three.pdf';
const FIFTY = '/wj-test/fifty.pdf';
/** Three pages, A4: the second one is landscape. */
const SMALL = '/wj-test/small.pdf';
const STEP = Math.exp(0.1);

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

/** One step of the wheel with Ctrl, up if not said. Returns whether the browser is stopped. */
function wheel({ scroller }: EngineHost, init: WheelEventInit = {}): boolean {
  const event = new WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    deltaY: -100,
    ...init,
  });
  scroller.dispatchEvent(event);
  return event.defaultPrevented;
}

const topOf = (page: number, zoom: number) => (page - 1) * (600 * zoom + 16);

describe('Engine, Ctrl and the wheel', () => {
  it('zooms, says so, and stops the browser', async () => {
    const host = await opened();
    expect(wheel(host)).toBe(true);
    expect(host.engine.effectiveZoom()).toBeCloseTo(STEP, 10);
    expect(host.told('zoomChanged')).toEqual([host.engine.effectiveZoom()]);
  });

  it('starts from the width of the page', async () => {
    const host = await opened({ zoom: 'page-width' });
    const before = host.engine.effectiveZoom();
    wheel(host, { deltaY: 100 });
    expect(host.engine.effectiveZoom()).toBeCloseTo(before / STEP, 10);
  });

  it('adds up the steps that come before a render', async () => {
    const host = await opened();
    wheel(host);
    wheel(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(STEP ** 2, 10);
    expect(host.told('zoomChanged')).toHaveLength(2);
  });

  it('keeps the place of the reader', async () => {
    const host = await opened({ page: 10 });
    wheel(host);
    host.sync();
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - topOf(10, STEP))).toBeLessThan(1);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it.each([
    ['without Ctrl', { ctrlKey: false }],
    ['that cannot be stopped', { cancelable: false }],
  ])('leaves to the browser an event %s', async (_, init) => {
    const host = await opened();
    expect(wheel(host, init)).toBe(false);
    expect(host.engine.effectiveZoom()).toBe(1);
    expect(host.told('zoomChanged')).toEqual([]);
  });

  it('leaves the event to the browser until there is a document', async () => {
    const host = mounted({ src: THREE });
    expect(wheel(host)).toBe(false);
    await ready(host);
    expect(host.engine.effectiveZoom()).toBe(1);
    expect(host.told('zoomChanged')).toEqual([]);
  });

  it.each([
    [10, -100],
    [50, -100],
    [0.1, 100],
  ])('stops the browser also at the limit, and says nothing: zoom %s', async (zoom, deltaY) => {
    const host = await opened({ zoom });
    const before = host.engine.effectiveZoom();
    expect(wheel(host, { deltaY })).toBe(true);
    expect(host.engine.effectiveZoom()).toBe(before);
    expect(host.told('zoomChanged')).toEqual([]);
  });

  it('leaves it to the browser for as long as the app wants', async () => {
    const host = await opened({ wheelZoom: false });
    expect(wheel(host)).toBe(false);
    expect(host.engine.effectiveZoom()).toBe(1);
    expect(host.told('zoomChanged')).toEqual([]);
    host.give({ wheelZoom: true });
    expect(wheel(host)).toBe(true);
    host.give({ wheelZoom: false });
    expect(wheel(host)).toBe(false);
    expect(host.told('zoomChanged')).toHaveLength(1);
  });

  it('goes on following the width after an event that does not zoom', async () => {
    const host = await opened({ zoom: 'page-width' });
    const before = host.engine.effectiveZoom();
    expect(wheel(host, { deltaY: 0 })).toBe(true);
    host.resize(500, 700);
    await settled(host);
    expect(host.engine.effectiveZoom()).toBeLessThan(before);
    expect(host.told('zoomChanged')).toEqual([]);
  });
});

describe('Engine, zoom of the app', () => {
  it.each([
    ['2', 2],
    ['page-with', 1],
    [undefined, 1],
  ])('takes %j from an app without types', async (zoom, expected) => {
    const host = await opened({ zoom: zoom as unknown as number });
    expect(host.engine.effectiveZoom()).toBe(expected);
  });

  it.each([1, NaN])('is not undone by an app that never updates it: %s', async (zoom) => {
    const host = await opened({ zoom });
    wheel(host);
    host.give({ page: 20 });
    await settled(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(STEP, 10);
    expect(Math.abs(host.scroller.scrollTop - topOf(20, STEP))).toBeLessThan(1);
    host.give({ src: THREE, zoom });
    await ready(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(STEP, 10);
  });

  it('can go back to the width, when the app gives back what is announced', async () => {
    const host = await opened({ zoom: 'page-width' });
    const width = host.engine.effectiveZoom();
    host.onZoom = (zoom) => host.give({ zoom });
    wheel(host);
    wheel(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(width * STEP ** 2, 10);
    host.give({ zoom: 'page-width' });
    expect(host.engine.effectiveZoom()).toBe(width);
    expect(host.told('zoomChanged')).toHaveLength(2);
  });

  it('takes a zoom given back late for a request', async () => {
    const host = await opened();
    wheel(host);
    wheel(host);
    const [first, second] = host.told('zoomChanged') as number[];
    host.give({ zoom: first });
    expect(host.engine.effectiveZoom()).toBe(first);
    host.give({ zoom: second });
    expect(host.engine.effectiveZoom()).toBe(second);
  });

  it('is used together with a page and with a source', async () => {
    const host = await opened();
    host.give({ zoom: 2, page: 5 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(5, 2));
    host.give({ src: THREE, zoom: 0.5, page: 2 });
    await ready(host);
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(0.5);
    expect(host.engine.contentHeight()).toBe(3 * 316 + 16);
  });

  it.each([1, 2])('is the last one given when attached again: %s', async (zoom) => {
    const host = await opened({ zoom });
    wheel(host);
    host.unmount();
    host.mount();
    expect(host.told('zoomChanged')).toHaveLength(1);
    expect(host.engine.status()).toBe('loading');
    await ready(host);
    expect(host.engine.effectiveZoom()).toBe(zoom);
    // One step: the listener of the first time is gone.
    wheel(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(zoom * STEP, 10);
    expect(host.told('zoomChanged')).toHaveLength(2);
  });

  it('is brought within the limits without a word', async () => {
    const host = await opened({ zoom: 50 });
    expect(host.engine.effectiveZoom()).toBe(10);
    expect(host.told('zoomChanged')).toEqual([]);
  });
});

describe('Engine, page fit', () => {
  /** What is around a page: 16 pixels on each side. */
  const AROUND = 32;
  /** An A4 page in CSS pixels, and in points. */
  const SHORT = (595 * 96) / 72;
  const LONG = (842 * 96) / 72;
  const PORTRAIT = [595, 842] as const;
  const LANDSCAPE = [842, 595] as const;
  /** Beside the vertical scrollbar, where the browser gives it a width. */
  const fitOf = ({ scroller }: EngineHost, width: number, height: number) =>
    Math.min((scroller.clientWidth - AROUND) / width, (scroller.offsetHeight - AROUND) / height);
  /** The page is in the window with all of its height, and the space around it. */
  const isWhole = (host: EngineHost, page: number) => {
    const box = host.host(page)!.getBoundingClientRect();
    const window = host.scroller.getBoundingClientRect();
    expect(box.top - window.top).toBeGreaterThan(15);
    expect(window.bottom - box.bottom).toBeGreaterThan(15);
    expect(box.left - window.left).toBeGreaterThan(15);
    expect(window.right - box.right).toBeGreaterThan(15);
  };

  it.each([
    [1400, 700],
    [500, 900],
  ])('shows each page whole, also of another size, in a window of %i by %i', async (...size) => {
    const host = mounted({ src: SMALL, zoom: 'page-fit' });
    host.resize(...size);
    await ready(host);
    for (const [page, width, height] of [
      [1, SHORT, LONG],
      [2, LONG, SHORT],
      [3, SHORT, LONG],
    ]) {
      host.engine.goTo(page);
      await host.until(() =>
        expect(host.engine.effectiveZoom()).toBeCloseTo(fitOf(host, width, height), 5),
      );
      await settled(host);
      isWhole(host, page);
    }
    expect(host.told('pageChanged')).toEqual([2, 3]);
  });

  it('follows the page of the reader, who is not moved by it', async () => {
    const host = await opened({ src: SMALL, zoom: 'page-fit' });
    await host.until(() => expect(host.engine.contentHeight()).toBeLessThan(3 * 700));
    host.scroller.scrollTop = 702;
    await settled(host);
    const { scrollTop } = host.scroller;
    expect(host.engine.effectiveZoom()).toBeCloseTo(fitOf(host, LONG, SHORT), 5);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(scrollTop);
    expect(host.told('pageChanged')).toEqual([2]);
  });

  it('shows a turned page whole', async () => {
    const host = await opened({ src: SMALL, zoom: 'page-fit', rotation: 90 });
    expect(host.engine.effectiveZoom()).toBeCloseTo(fitOf(host, LONG, SHORT), 5);
    isWhole(host, 1);
    host.give({ rotation: 180 });
    await settled(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(fitOf(host, SHORT, LONG), 5);
    isWhole(host, 1);
  });

  it('is 1 until there is a document', () => {
    expect(mounted({ zoom: 'page-fit' }).engine.effectiveZoom()).toBe(1);
  });

  it('keeps its zoom and its place while the viewer is hidden', async () => {
    const host = await opened({ zoom: 'page-fit' });
    host.engine.goTo(20, 0.5);
    await settled(host);
    const { scrollTop } = host.scroller;
    const zoom = host.engine.effectiveZoom();
    host.scroller.style.display = 'none';
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(zoom);
    host.scroller.style.display = '';
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(zoom);
    expect(host.scroller.scrollTop).toBe(scrollTop);
  });

  it('is not changed by a horizontal scrollbar', async () => {
    const host = await opened({ src: SMALL, zoom: 'page-fit' });
    const zoom = host.engine.effectiveZoom();
    vi.spyOn(host.scroller, 'clientHeight', 'get').mockReturnValue(685);
    host.scroller.dispatchEvent(new Event('scroll'));
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(zoom);
  });

  it('goes to the start of the page when it is chosen, and not at a resize', async () => {
    const host = await opened();
    host.engine.goTo(20, 0.5);
    await settled(host);
    host.give({ zoom: 'page-fit' });
    await settled(host);
    isWhole(host, 20);

    host.engine.goTo(20, 0.5);
    host.resize(1000, 500);
    await settled(host);
    const height = 600 * host.engine.effectiveZoom();
    expect(host.engine.effectiveZoom()).toBeCloseTo(fitOf(host, 800, 600), 5);
    const top = 19 * (height + 16) + height / 2;
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(2);
    expect(host.told('pageChanged')).toEqual([20]);
  });

  it('goes to the page that comes with it, the first time and later', async () => {
    const host = mounted({ src: FIFTY, zoom: 'page-fit', page: 7 });
    host.engine.goTo(7, 0.5);
    await ready(host);
    await settled(host);
    const step = 600 * host.engine.effectiveZoom() + 16;
    expect(Math.abs(host.scroller.scrollTop - 6 * step - (step - 16) / 2)).toBeLessThan(2);
    host.give({ zoom: 1 });
    host.give({ zoom: 'page-fit', page: 9 });
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - 8 * step)).toBeLessThan(2);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('follows the width when it is automatic, but not over 125 %', async () => {
    const host = await opened({ zoom: 'page-width' });
    host.resize(400, 700);
    await settled(host);
    const narrow = host.engine.effectiveZoom();
    expect(narrow).toBeLessThan(1.25);
    host.give({ zoom: 'auto' });
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(narrow);
    host.resize(1900, 700);
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(1.25);
    wheel(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(1.25 * STEP, 10);
  });

  it('gives a number to Ctrl and the wheel', async () => {
    const host = await opened({ zoom: 'page-fit' });
    const before = host.engine.effectiveZoom();
    wheel(host);
    expect(host.engine.effectiveZoom()).toBeCloseTo(before * STEP, 10);
    expect(host.told('zoomChanged')).toEqual([host.engine.effectiveZoom()]);
  });

  /** Two landscape pages at the end, in a tall window: both of them are seen whole together. */
  it('reaches the last page only when it is asked, if the end shows two pages', async () => {
    const pages = [...Array.from({ length: 8 }, () => PORTRAIT), LANDSCAPE, LANDSCAPE];
    const host = mounted({ src: emptyPages(pages), zoom: 'page-fit' });
    host.resize(500, 900);
    await ready(host);
    host.engine.goTo(8);
    await settled(host);
    for (let step = 0; step < 20; step++) {
      host.scroller.scrollTop += 100;
      await settled(host);
    }
    // A known limit (D16).
    expect(host.told('pageChanged')).toEqual([8, 9]);
    host.engine.goTo(10);
    await settled(host);
    await settled(host);
    expect(host.told('pageChanged')).toEqual([8, 9, 10]);
    expect(host.engine.effectiveZoom()).toBeCloseTo(fitOf(host, LONG, SHORT), 5);
  });
});
