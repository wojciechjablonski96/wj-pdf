import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { emptyPages } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';

/** Pages of 800 by 600, with 16 pixels above each. */
const THREE = '/wj-test/three.pdf';
const FIFTY = '/wj-test/fifty.pdf';
/** The same document, for the engine another one. */
const OTHER = '/wj-test/fifty.pdf?other';
/** A4, with a landscape page in the middle. */
const SMALL = '/wj-test/small.pdf';
/** The space above each page, and after the last one. */
const SPACE = 16;
const STEP = 600 + SPACE;

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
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

/** Opens a document, 50 pages if not said, and waits until everything is still. */
async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = mounted({ src: FIFTY, ...inputs });
  await ready(host);
  await settled(host);
  return host;
}

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

async function readerGoesTo(host: EngineHost, top: number): Promise<void> {
  host.scroller.scrollTop = top;
  await settled(host);
}

const topOf = (page: number) => (page - 1) * STEP;

it.each([
  ['endless', '9'.repeat(400), '9'.repeat(400), 100_000],
  ['almost nothing', '0.0001', '0.0001', 1],
])('Engine gives a possible size to a page that is %s', async (_, width, height, side) => {
  const host = await opened({ src: emptyPages([[width, height]]) });
  expect(host.engine.pages()).toEqual([
    {
      index: 0,
      isBeside: false,
      top: `${SPACE}px`,
      left: null,
      margin: null,
      width: side,
      height: side,
    },
  ]);
  expect(host.engine.contentHeight()).toBeCloseTo(side + 2 * SPACE, 0);
});

describe('Engine, page of the app', () => {
  it('opens at a page that was given before the document', async () => {
    const host = mounted({ page: 41 });
    host.give({ src: FIFTY });
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(41));
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('starts another document from page 1, and says so', async () => {
    const host = await opened({ page: 7 });
    host.give({ src: OTHER });
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
    expect(host.told('pageChanged')).toEqual([1]);
  });

  it('starts another document from the page given with it', async () => {
    const host = await opened({ page: 7 });
    host.give({ src: OTHER, page: 12 });
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(12));
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('starts another document from the page given with it, where the reader was', async () => {
    const host = await opened({ page: 7 });
    await readerGoesTo(host, topOf(9));
    host.give({ src: OTHER, page: 9 });
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(9));
  });

  it('starts another document from the page given while it loads', async () => {
    const host = await opened({ page: 7 });
    host.give({ src: OTHER });
    host.sync();
    host.give({ page: 12 });
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(12));
  });

  it('forgets the page of a document that failed', async () => {
    const host = mounted({ src: '/wj-test/damaged.pdf', page: 41 });
    await host.until(() => expect(host.engine.status()).toBe('failed'));
    host.give({ src: FIFTY });
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
    expect(host.told('pageChanged')).toEqual([1]);
  });

  it('is not moved by an app that never updates the page, until it asks for another', async () => {
    const host = await opened({ page: 5 });
    await readerGoesTo(host, topOf(7));
    expect(host.told('pageChanged')).toEqual([7]);
    host.give({ page: 5 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(7));
    host.give({ page: 6 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(6));
    expect(host.told('pageChanged')).toEqual([7]);
  });

  it('is not moved by its own page given back', async () => {
    const host = await opened();
    host.onPage = (page) => host.give({ page });
    await readerGoesTo(host, topOf(7) + 100);
    await readerGoesTo(host, topOf(8) + 100);
    expect(host.scroller.scrollTop).toBe(topOf(8) + 100);
    host.give({ page: 9 });
    host.give({ page: 8 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(8));
  });

  it('takes a page given back late for a request', async () => {
    const host = await opened();
    await readerGoesTo(host, topOf(7));
    await readerGoesTo(host, topOf(8) + 100);
    host.give({ page: 7 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(7));
    host.give({ page: 8 });
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(8));
  });

  it.each([
    [0, 1],
    [2.5, 2],
    [NaN, 1],
    [500, 3],
  ])('corrects page %s to %s, before and after loading', async (wrong, right) => {
    const host = await opened({ src: THREE, page: wrong });
    expect(host.told('pageChanged')).toEqual([right]);
    host.give({ page: right === 1 ? 2 : 1 });
    await settled(host);
    host.give({ page: wrong });
    await settled(host);
    expect(host.told('pageChanged')).toEqual([right, right]);
  });

  it('corrects the page also when the reader is already there', async () => {
    const host = await opened({ src: THREE, page: 3 });
    host.give({ page: 500 });
    host.sync();
    host.give({ page: 600 });
    host.sync();
    expect(host.told('pageChanged')).toEqual([3, 3]);
  });

  it('corrects a page given in the answer to the event', async () => {
    const host = await opened({ src: THREE, page: 3 });
    host.onPage = () => {
      host.onPage = () => undefined;
      host.give({ page: 600 });
    };
    host.give({ page: 500 });
    host.sync();
    expect(host.told('pageChanged')).toEqual([3, 3]);
  });
});

describe('Engine, place of the reader', () => {
  it('goes to a part of the same page at once, and then follows the reader', async () => {
    const host = await opened({ page: 3 });
    host.engine.goTo(3, 0.5);
    expect(host.scroller.scrollTop).toBe(topOf(3) + 300);
    await readerGoesTo(host, topOf(5));
    expect(host.told('pageChanged')).toEqual([5]);
  });

  it('goes to a page also with a smooth scroll in the styles of the app', async () => {
    const host = await opened();
    host.scroller.style.scrollBehavior = 'smooth';
    host.engine.goTo(9);
    expect(host.scroller.scrollTop).toBe(topOf(9));
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(9));
    expect(host.told('pageChanged')).toEqual([9]);
  });

  it('keeps the last goTo before the viewer is in the page', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.engine.goTo(30);
    host.engine.goTo(20, 0.5);
    host.give({ src: FIFTY, page: 4 });
    host.mount();
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(20) + 300);
    expect(host.told('pageChanged')).toEqual([20]);
  });

  it('keeps the place at a zoom, also when the reader scrolls before the render', async () => {
    const host = await opened({ page: 10 });
    host.give({ zoom: 2 });
    host.flush();
    host.scroller.scrollTop = topOf(10) + SPACE + 60;
    await frames(3);
    host.sync();
    // A tenth of page 10.
    expect(host.scroller.scrollTop).toBe(9 * (1200 + SPACE) + SPACE + 120);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(9 * (1200 + SPACE) + SPACE + 120);
  });

  it('keeps the place when the window becomes narrower', async () => {
    const host = await opened({ page: 10, zoom: 'page-width' });
    const zoom = host.engine.effectiveZoom();
    host.resize(600, 700);
    await settled(host);
    expect(host.engine.effectiveZoom()).toBeLessThan(zoom);
    const top = 9 * (600 * host.engine.effectiveZoom() + SPACE);
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(1);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('keeps the place when a scroll event comes before the resize is told', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.resize(1000, 300);
    host.give({ src: FIFTY, page: 50 });
    host.mount();
    await ready(host);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(50));
    // The browser can no longer have page 50 at the top, and moves to page 49.
    host.resize(1000, 700);
    host.scroller.dispatchEvent(new Event('scroll'));
    await settled(host);
    expect(host.told('pageChanged')).toEqual([]);
    host.resize(1000, 300);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(topOf(50));
  });

  it('keeps the place at a resize after which there is nothing to render', async () => {
    const host = await opened({ page: 50 });
    host.resize(1000, 300);
    await settled(host);
    host.engine.goTo(50, 0.1);
    host.resize(1000, 600);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(50 * STEP + SPACE - 600);
    const pages = host.engine.pages();
    host.resize(1000, 300);
    await settled(host);
    expect(host.engine.pages()).toBe(pages);
    expect(host.scroller.scrollTop).toBe(topOf(50) + 60);
  });

  it('goes to a page that is past the end of the layout in the DOM', async () => {
    const host = await opened();
    host.give({ zoom: 2 });
    host.engine.goTo(48);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(47 * (1200 + SPACE));
    expect(host.told('pageChanged')).toEqual([48]);
  });

  it('keeps the place when a render changes the zoom and the width of the window', async () => {
    const host = await opened({ page: 40, zoom: 0.5 });
    host.resize(400, 700);
    await settled(host);
    host.give({ zoom: 'page-width' });
    host.flush();
    // The same render writes both, and the new width makes another layout.
    host.resize(1000, 700);
    host.render();
    await settled(host);
    const top = 39 * (600 * host.engine.effectiveZoom() + SPACE);
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(1);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('keeps the place when the size of a page before it arrives', async () => {
    const host = await opened({ src: SMALL, page: 3 });
    await host.until(() => expect(host.engine.pages().at(-2)?.width).toBeGreaterThan(1000));
    await settled(host);
    const third = host.engine.pages().at(-1)!;
    expect(Math.abs(host.scroller.scrollTop - (Number.parseFloat(third.top) - SPACE))).toBeLessThan(
      1,
    );
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('keeps the page when a render changes the zoom and the height of the window', async () => {
    const host = await opened({ src: THREE, page: 3 });
    expect(host.scroller.scrollTop).toBe(3 * STEP + SPACE - 700);
    host.give({ zoom: 1.2 });
    host.flush();
    // The same render writes both.
    host.resize(1000, 1500);
    host.render();
    await settled(host);
    expect(host.scroller.scrollTop).toBe(3 * (720 + SPACE) + SPACE - 1500);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('keeps the place and the zoom while it is hidden', async () => {
    const host = await opened({ page: 10, zoom: 'page-width' });
    const zoom = host.engine.effectiveZoom();
    const top = host.scroller.scrollTop;
    host.scroller.style.display = 'none';
    await settled(host);
    expect(host.engine.pages()).toEqual([]);
    expect(host.engine.effectiveZoom()).toBe(zoom);
    host.scroller.style.display = '';
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(zoom);
    expect(host.scroller.scrollTop).toBe(top);
    expect(host.engine.pages().length).toBeGreaterThan(0);
    expect(host.told('pageChanged')).toEqual([]);
  });
});

describe('Engine, layout', () => {
  it('tells where the pages are', async () => {
    const { engine } = await opened({ page: 10, zoom: 0.5 });
    expect(engine.contentHeight()).toBe(50 * (300 + SPACE) + SPACE);
    // The window is 700 high: pages 10, 11 and 12, and one on each side.
    expect(engine.pages().map(({ index }) => index)).toEqual([8, 9, 10, 11, 12]);
    const top = 9 * (300 + SPACE) + SPACE;
    expect(engine.pages()[1]).toMatchObject({ index: 9, top: `${top}px`, width: 400, height: 300 });
  });

  it.each([
    ['a number', 1.5, 1.5],
    ['too large a number', 99, 10],
    ['not a number', NaN, 1],
    ['the width of the window', 'page-width' as const, 953 / 800],
  ])('zooms by %s', async (_, zoom, effective) => {
    const { engine } = await opened({ zoom });
    expect(engine.effectiveZoom()).toBeCloseTo(effective, 5);
  });

  it('has a zoom of 1 without a document, whatever the width', () => {
    expect(mounted({ zoom: 'page-width' }).engine.effectiveZoom()).toBe(1);
  });

  it('gives the same pages while the reader stays among them', async () => {
    const host = await opened({ page: 10 });
    const pages = host.engine.pages();
    await readerGoesTo(host, topOf(10) + 50);
    expect(host.engine.pages()).toBe(pages);
    await readerGoesTo(host, topOf(11) + 50);
    expect(host.engine.pages()).not.toBe(pages);
  });

  it('gives new pages for each new layout, also when there are none', async () => {
    const host = await opened();
    host.scroller.style.display = 'none';
    await settled(host);
    const pages = host.engine.pages();
    host.give({ zoom: 2 });
    expect(host.engine.pages()).toEqual([]);
    expect(host.engine.pages()).not.toBe(pages);
  });

  it('does not give the sizes of a document to the next one', async () => {
    const host = await opened({ src: SMALL });
    await host.until(() => expect(host.engine.pages()[1].width).toBeGreaterThan(1000));
    host.give({ src: THREE });
    await ready(host);
    expect(host.engine.pages()[1].width).toBe(800);
  });
});

describe('Engine, styles', () => {
  it('does not let the browser move the reader', () => {
    expect(getComputedStyle(mounted().scroller).overflowAnchor).toBe('none');
  });

  it('keeps the space of the scrollbar, so that the width does not depend on it', () => {
    const { scroller } = mounted();
    expect(scroller.offsetWidth - scroller.clientWidth).toBeGreaterThan(0);
  });

  it('centres a narrow page, and starts a wide one from its left edge', async () => {
    const host = await opened({ src: SMALL, zoom: 1 });
    // The first page is 793 wide, the second one 1123, and the window 985.
    const left = host.scroller.getBoundingClientRect().left;
    const startOf = (page: number) => host.host(page)!.getBoundingClientRect().left - left;
    expect(startOf(1)).toBeCloseTo((985 - (595 * 96) / 72) / 2, 0);
    expect(startOf(2)).toBeCloseTo(0, 0);
    expect(host.scroller.scrollWidth).toBeGreaterThan(1100);
  });
});
