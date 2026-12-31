import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';

/** 50 pages of 800 by 600. */
const FIFTY = '/wj-test/fifty.pdf';
/** The space before each page, and after the last one. */
const SPACE = 16;
/** How far a page is from the next, at a zoom of 1. */
const STEP = 800 + SPACE;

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

/** Where a page is seen in the window of the document, in whole pixels. */
function seenAt(host: EngineHost, page: number): [left: number, top: number] {
  const window = host.scroller.getBoundingClientRect();
  const box = host.host(page)?.getBoundingClientRect();
  return [
    Math.round((box?.left ?? Number.NaN) - window.left),
    Math.round((box?.top ?? Number.NaN) - window.top),
  ];
}

async function scrolled(host: EngineHost, to: ScrollToOptions): Promise<void> {
  host.scroller.scrollTo({ ...to, behavior: 'instant' });
  await settled(host);
}

describe('Engine, the horizontal scroll', () => {
  it('puts the pages side by side, in the middle of the height of the window', async () => {
    const host = await opened({ scroll: 'horizontal' });
    const { engine, scroller } = host;
    const middle = Math.round((scroller.clientHeight - 600) / 2);
    expect(engine.isRow()).toBe(true);
    expect([seenAt(host, 1), seenAt(host, 2)]).toEqual([
      [SPACE, middle],
      [SPACE + STEP, middle],
    ]);
    expect([scroller.scrollWidth, scroller.scrollHeight]).toEqual([
      50 * STEP + SPACE,
      scroller.clientHeight,
    ]);
  });

  it('has in the DOM the pages in the window and one on each side', async () => {
    const host = await opened({ scroll: 'horizontal', page: 10 });
    expect(host.engine.pages().map(({ index }) => index)).toEqual([8, 9, 10, 11]);
    await scrolled(host, { left: 20 * STEP + 50 });
    expect(host.engine.pages().map(({ index }) => index)).toEqual([19, 20, 21, 22]);
  });

  it('follows the reader, and says the page', async () => {
    const host = await opened({ scroll: 'horizontal' });
    await scrolled(host, { left: 4 * STEP + 10 });
    expect(pageOf(host)).toBe(5);
    expect(host.told('pageChanged')).toEqual([5]);
    await scrolled(host, { left: 99_999 });
    expect(pageOf(host)).toBe(50);
    const { clientWidth } = host.scroller;
    expect(seenAt(host, 50)[0] + 800 + SPACE).toBe(clientWidth);
  });

  it('goes to a page and to a part of its height', async () => {
    const host = await opened({ scroll: 'horizontal', zoom: 2 });
    host.engine.goTo(7, 0.25);
    await settled(host);
    expect(host.scroller.scrollLeft).toBe(6 * (1600 + SPACE));
    expect(seenAt(host, 7)).toEqual([SPACE, SPACE - 300]);
    expect(host.engine.readerPlace()).toMatchObject({ page: 7, position: 0.25 });
  });

  it('goes one page at a time', async () => {
    const host = await opened({ scroll: 'horizontal', spread: 'odd' });
    host.engine.goToNext();
    await settled(host);
    expect(pageOf(host)).toBe(2);
    host.engine.goToPrevious();
    await settled(host);
    expect(pageOf(host)).toBe(1);
  });

  it('keeps the page and the line when the zoom changes', async () => {
    const host = await opened({ scroll: 'horizontal', zoom: 2, page: 12 });
    await scrolled(host, { top: 200 });
    await given(host, { zoom: 3 });
    expect(pageOf(host)).toBe(12);
    expect(seenAt(host, 12)).toEqual([SPACE, SPACE - 300]);
  });

  it('shows a whole page, also after the viewer was hidden', async () => {
    const host = await opened({ scroll: 'horizontal', zoom: 'page-fit', page: 3 });
    const { engine, scroller } = host;
    const zoom = engine.effectiveZoom();
    expect(zoom).toBeGreaterThan(1);
    expect(scroller.scrollHeight).toBe(scroller.clientHeight);
    host.viewer.style.display = 'none';
    await settled(host);
    expect(engine.effectiveZoom()).toBe(zoom);
    expect(engine.pages()).toEqual([]);
    host.viewer.style.display = '';
    await host.until(() => expect(engine.pages()).not.toEqual([]));
    await settled(host);
    expect([engine.effectiveZoom(), pageOf(host)]).toEqual([zoom, 3]);
    expect(seenAt(host, 3)[0]).toBe(SPACE);
  });

  it('goes to the right also in an app that is written from the right', async () => {
    document.documentElement.dir = 'rtl';
    const host = await opened({ scroll: 'horizontal', page: 2 });
    expect(host.scroller.scrollLeft).toBe(STEP);
    expect(seenAt(host, 3)[0]).toBe(SPACE + STEP);
    expect(getComputedStyle(host.host(2)!).direction).toBe('rtl');
  });
});

describe('Engine, to and from the horizontal scroll', () => {
  it('keeps the page, and leaves the pages in the middle when it ends', async () => {
    const host = await opened({ page: 20 });
    await given(host, { scroll: 'horizontal' });
    expect([pageOf(host), host.scroller.scrollLeft]).toEqual([20, 19 * STEP]);
    await given(host, { scroll: 'vertical' });
    expect([pageOf(host), host.scroller.scrollLeft]).toEqual([20, 0]);
    expect(host.host(20)?.offsetLeft).toBe(Math.round((host.scroller.clientWidth - 800) / 2));
    expect(host.content.style.width).toBe('');
  });

  it('begins at the left edge of pages that are wider than the window', async () => {
    const host = await opened({ page: 20, zoom: 2, scroll: 'horizontal' });
    await given(host, { scroll: 'vertical' });
    expect([pageOf(host), host.scroller.scrollLeft]).toEqual([20, 0]);
  });
});

describe('Engine, the wheel in the horizontal scroll', () => {
  function wheel({ scroller }: EngineHost, init: WheelEventInit = {}): boolean {
    const event = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: 100,
      ...init,
    });
    scroller.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it('moves the row when no page is higher than the window', async () => {
    const host = await opened({ scroll: 'horizontal' });
    expect(wheel(host)).toBe(true);
    expect(host.scroller.scrollLeft).toBe(100);
    await given(host, { zoom: 2 });
    const { scrollLeft } = host.scroller;
    expect(wheel(host)).toBe(false);
    expect(host.scroller.scrollLeft).toBe(scrollLeft);
  });

  it('zooms with Ctrl, and is of the browser in the other scrolls', async () => {
    const host = await opened({ scroll: 'horizontal' });
    expect(wheel(host, { ctrlKey: true, deltaY: -100 })).toBe(true);
    expect(host.engine.effectiveZoom()).toBeGreaterThan(1);
    await given(host, { scroll: 'vertical', zoom: 0.5 });
    expect(wheel(host)).toBe(false);
  });
});
