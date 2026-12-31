import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { WjPdfScroll, WjPdfSpread } from './bands';
import type { EngineInputs } from './engine';

/** 50 pages of 800 by 600. */
const FIFTY = '/wj-test/fifty.pdf';
/** The space above each band, and after the last one. */
const SPACE = 16;
/** How far a band of whole pages is from the next, at a zoom of 1. */
const STEP = 600 + SPACE;

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  document.documentElement.removeAttribute('dir');
});

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

/** Opens a document in a window of 1000 by 700. */
async function opened(inputs: Partial<EngineInputs>): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: FIFTY, ...inputs });
  host.mount();
  await host.until(() => expect(host.engine.status()).toBe('ready'));
  await settled(host);
  return host;
}

async function given(host: EngineHost, inputs: Partial<EngineInputs>): Promise<void> {
  host.give(inputs);
  host.sync();
  await settled(host);
}

/** The page of the reader, from 1. */
const pageOf = (host: EngineHost) => host.engine.readerPlace()?.page;

/** The left and the top of a page in the content, in whole pixels. */
function cornerOf(host: EngineHost, page: number): [left: number, top: number] {
  const element = host.host(page);
  return [element?.offsetLeft ?? Number.NaN, element?.offsetTop ?? Number.NaN];
}

describe('Engine, the pages of a spread', () => {
  it.each<[WjPdfSpread, [number, [number, number]][]]>([
    // Each page is 400 wide, and the window has the space of no bar: the middle is at 500.
    [
      'odd',
      [
        [1, [100, SPACE]],
        [2, [500, SPACE]],
        [3, [100, 300 + 2 * SPACE]],
      ],
    ],
    [
      'even',
      [
        [1, [300, SPACE]],
        [2, [100, 300 + 2 * SPACE]],
        [3, [500, 300 + 2 * SPACE]],
      ],
    ],
  ])('touch, in the middle of the window, when it is %s', async (spread, corners) => {
    const host = await opened({ spread, zoom: 0.5 });
    const bar = host.scroller.offsetWidth - host.scroller.clientWidth;
    for (const [page, [left, top]] of corners) {
      const [x, y] = cornerOf(host, page);
      expect(Math.abs(x - (left - bar / 2))).toBeLessThanOrEqual(1);
      expect(y).toBe(top);
    }
  });

  it('begin at the left edge when they are wider than the window', async () => {
    const host = await opened({ spread: 'odd', zoom: 2 });
    expect(cornerOf(host, 1)[0]).toBe(0);
    expect(cornerOf(host, 2)[0]).toBe(1600);
    expect(host.scroller.scrollWidth).toBe(3200);
  });

  it('keep page 1 on the left in an app that is written from the right', async () => {
    document.documentElement.dir = 'rtl';
    const host = await opened({ spread: 'odd', zoom: 0.5 });
    expect(cornerOf(host, 1)[0]).toBeLessThan(cornerOf(host, 2)[0]);
    expect(getComputedStyle(host.scroller).direction).toBe('ltr');
    expect(getComputedStyle(host.host(1) as HTMLElement).direction).toBe('rtl');
  });

  it('are one under the other again without the spread, by the style sheet', async () => {
    const host = await opened({ spread: 'odd', zoom: 0.5 });
    expect(host.engine.isSideBySide()).toBe(true);
    await given(host, { spread: 'none' });
    expect(host.engine.isSideBySide()).toBe(false);
    expect(host.engine.pages().map(({ left }) => left)).toEqual([null, null, null, null]);
  });
});

describe('Engine, the wrapped scroll', () => {
  it('has as many pages side by side as fit, with a space between them', async () => {
    const host = await opened({ scroll: 'wrapped', zoom: 0.5 });
    const [first, second, third] = [1, 2, 3].map((page) => cornerOf(host, page));
    expect(second[0] - first[0]).toBe(400 + SPACE);
    expect(second[1]).toBe(first[1]);
    expect(third).toEqual([first[0], 300 + 2 * SPACE]);
  });

  it('keeps the place when the width of the window changes', async () => {
    const host = await opened({ scroll: 'wrapped', zoom: 0.5 });
    host.engine.goTo(41, 0.5);
    await settled(host);
    for (const [width, before] of [
      [1400, 13],
      [2000, 10],
      [600, 40],
    ]) {
      host.resize(width, 700);
      await host.until(() => expect(host.scroller.scrollTop).toBeCloseTo(before * 316 + 150, -1));
      expect(host.engine.readerPlace()).toEqual({ page: 41, position: expect.closeTo(0.5, 1) });
    }
  });

  it('gives no meaning to the spread, which is there again after', async () => {
    const host = await opened({ scroll: 'wrapped', spread: 'even', zoom: 0.5 });
    expect(cornerOf(host, 2)[1]).toBe(SPACE);
    await given(host, { scroll: 'vertical' });
    expect(cornerOf(host, 2)[1]).toBe(300 + 2 * SPACE);
    expect(cornerOf(host, 3)[1]).toBe(300 + 2 * SPACE);
  });
});

describe('Engine, the zooms of the layouts', () => {
  const zoomOf = async (inputs: Partial<EngineInputs>) => {
    const host = await opened(inputs);
    return { zoom: host.engine.effectiveZoom(), width: host.scroller.clientWidth - 32 };
  };

  it('fills the width with two pages when they are in pairs', async () => {
    const pairs = await zoomOf({ zoom: 'page-width', spread: 'even' });
    expect(pairs.zoom).toBeCloseTo(pairs.width / 1600, 5);
    const grid = await zoomOf({ zoom: 'page-width', spread: 'even', scroll: 'wrapped' });
    expect(grid.zoom).toBeCloseTo(grid.width / 800, 5);
  });

  it('shows whole the page alone, and then the two together', async () => {
    const host = await opened({ zoom: 'page-fit', spread: 'even' });
    expect(host.engine.effectiveZoom()).toBeCloseTo((700 - 2 * SPACE) / 600, 5);
    host.engine.goTo(3);
    await settled(host);
    const width = host.scroller.clientWidth - 32;
    expect(host.engine.effectiveZoom()).toBeCloseTo(width / 1600, 5);
    expect(pageOf(host)).toBe(3);
  });
});

describe('Engine, the place in the layouts', () => {
  it('is the same through all of them', async () => {
    const host = await opened({ zoom: 0.5 });
    host.engine.goTo(40, 0.5);
    await settled(host);
    const layouts: [WjPdfScroll, WjPdfSpread][] = [
      ['vertical', 'odd'],
      ['vertical', 'even'],
      ['wrapped', 'none'],
      ['vertical', 'none'],
    ];
    for (const [scroll, spread] of layouts) {
      await given(host, { scroll, spread });
      expect(host.engine.readerPlace()).toEqual({ page: 40, position: expect.closeTo(0.5, 1) });
      await given(host, { zoom: 0.8, rotation: 90 });
      await given(host, { zoom: 0.5, rotation: 0 });
      expect(host.engine.readerPlace()).toEqual({ page: 40, position: expect.closeTo(0.5, 1) });
    }
    expect(host.told('pageChanged')).toEqual([40]);
  });

  it('stays at the page that the app gave, beside another one', async () => {
    const host = await opened({ page: 3, spread: 'even', zoom: 1 });
    expect(pageOf(host)).toBe(3);
    host.scroller.scrollTop += 200;
    await settled(host);
    expect(pageOf(host)).toBe(3);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('shows the page on the right when the two are wider than the window', async () => {
    const host = await opened({ spread: 'even', zoom: 2 });
    host.engine.goTo(3);
    await settled(host);
    expect(host.scroller.scrollLeft).toBe(1600);
    host.engine.goTo(4);
    await settled(host);
    expect(host.scroller.scrollLeft).toBe(0);
  });

  it('shows the current page when a pair takes its place', async () => {
    const host = await opened({ page: 3, zoom: 2 });
    await given(host, { spread: 'even' });
    expect(pageOf(host)).toBe(3);
    expect(host.scroller.scrollLeft).toBe(1600);
    await given(host, { spread: 'odd' });
    expect(host.scroller.scrollLeft).toBe(0);
  });

  it('shows a page that is alone after the one on the right of a pair', async () => {
    const host = await opened({ spread: 'even', zoom: 2 });
    host.engine.goTo(3);
    await settled(host);
    host.engine.goTo(1);
    await settled(host);
    expect(host.scroller.scrollLeft).toBe(0);
  });

  it('shows the page that is given together with a new zoom or a new spread', async () => {
    const host = await opened({ spread: 'even', zoom: 0.5 });
    await given(host, { zoom: 2, page: 3 });
    expect(host.scroller.scrollLeft).toBe(1600);
    await given(host, { spread: 'none', page: 1 });
    await given(host, { spread: 'odd', page: 2 });
    expect(host.scroller.scrollLeft).toBe(1600);
  });

  it('keeps the column of the reader when each page is alone', async () => {
    const host = await opened({ zoom: 2 });
    host.scroller.scrollLeft = 300;
    host.engine.goTo(3);
    await settled(host);
    expect(host.scroller.scrollLeft).toBe(300);
  });
});

describe('Engine, one step at a time', () => {
  it('goes from a pair to the next and back, and stops at the ends', async () => {
    const host = await opened({ spread: 'even', zoom: 0.5 });
    const { engine } = host;
    const seen: (number | undefined)[] = [];
    const step = async (go: () => boolean) => {
      expect(go()).toBe(true);
      await settled(host);
      seen.push(pageOf(host));
    };
    expect([engine.hasPrevious(), engine.hasNext()]).toEqual([false, true]);
    expect(engine.goToPrevious()).toBe(false);
    await step(() => engine.goToNext());
    await step(() => engine.goToNext());
    await step(() => engine.goToPrevious());
    await step(() => engine.goToPrevious());
    expect(seen).toEqual([2, 4, 2, 1]);
    engine.goTo(50);
    await settled(host);
    expect([engine.hasPrevious(), engine.hasNext(), engine.goToNext()]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('goes one page at a time when each is alone', async () => {
    const host = await opened({ page: 7 });
    expect(host.engine.goToNext()).toBe(true);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(7 * STEP);
    expect(pageOf(host)).toBe(8);
  });

  it('has nowhere to go without a document', () => {
    const host = new EngineHost();
    hosts.push(host);
    host.mount();
    const { engine } = host;
    expect([engine.hasNext(), engine.hasPrevious()]).toEqual([false, false]);
    expect([engine.goToNext(), engine.goToPrevious()]).toEqual([false, false]);
  });
});
