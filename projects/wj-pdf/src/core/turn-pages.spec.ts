import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';
import { SWIPING_CLASS } from './turn-pages';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  document.getSelection()?.removeAllRanges();
  hosts.splice(0).forEach((host) => host.unmount());
});

async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

/** 50 pages of 800 by 600, one at a time, in a window of 1000 by 700. */
async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', scroll: 'page', zoom: 1, page: 5, ...inputs });
  host.mount();
  await host.until(() => expect(host.engine.status()).toBe('ready'));
  await settled(host);
  return host;
}

/** Pages twice as large: 1600 by 1200, that scroll both ways. */
const openedLarge = () => opened({ zoom: 2 });

const pageOf = (host: EngineHost) => host.engine.readerPlace()?.page;
const endOf = ({ scroller }: EngineHost) => scroller.scrollHeight - scroller.clientHeight;

async function scrolled(host: EngineHost, top: number): Promise<void> {
  host.scroller.scrollTo(0, top);
  await settled(host);
}

/** Returns whether the viewer has taken the key, and the browser does nothing with it. */
async function press(
  host: EngineHost,
  key: string,
  init: KeyboardEventInit = {},
  on: Element = host.scroller,
): Promise<boolean> {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
    ...init,
  });
  on.dispatchEvent(event);
  await settled(host);
  return event.defaultPrevented;
}

describe('The keys, one page at a time', () => {
  it.each([
    ['PageDown', {}, 6],
    [' ', {}, 6],
    ['ArrowRight', {}, 6],
    ['PageUp', {}, 4],
    [' ', { shiftKey: true }, 4],
    ['ArrowLeft', {}, 4],
    ['Home', {}, 1],
    ['End', {}, 50],
  ])('%s %o turns a page that is whole in the window', async (key, init, page) => {
    const host = await opened();
    expect(await press(host, key, init)).toBe(true);
    expect(pageOf(host)).toBe(page);
  });

  it.each([
    ['ArrowDown', {}],
    ['ArrowUp', {}],
    ['a', {}],
    ['PageDown', { ctrlKey: true }],
    ['ArrowLeft', { altKey: true }],
    ['ArrowRight', { metaKey: true }],
    ['ArrowRight', { shiftKey: true }],
    ['End', { shiftKey: true }],
    ['PageDown', { shiftKey: true }],
  ])('%s %o is for the browser and the app', async (key, init) => {
    const host = await opened();
    expect(await press(host, key, init)).toBe(false);
    expect(pageOf(host)).toBe(5);
  });

  it('scroll a tall page, and turn it at its end', async () => {
    const host = await openedLarge();
    expect(await press(host, 'PageDown')).toBe(false);
    expect(pageOf(host)).toBe(5);
    await scrolled(host, endOf(host));
    expect(await press(host, 'PageDown')).toBe(true);
    expect(pageOf(host)).toBe(6);
    expect(host.scroller.scrollTop).toBeLessThanOrEqual(16);
  });

  it('go up to the end of the page before', async () => {
    const host = await openedLarge();
    await scrolled(host, 0);
    expect(await press(host, 'PageUp')).toBe(true);
    expect(pageOf(host)).toBe(4);
    expect(endOf(host) - host.scroller.scrollTop).toBeLessThanOrEqual(1);
  });

  it('move to the side in a page that is wider than the window', async () => {
    const host = await openedLarge();
    expect(await press(host, 'ArrowRight')).toBe(false);
    expect(await press(host, 'ArrowLeft')).toBe(false);
    expect(pageOf(host)).toBe(5);
  });

  it('do nothing after the last page and before the first', async () => {
    const host = await opened({ page: 50 });
    expect(await press(host, 'PageDown')).toBe(false);
    expect(await press(host, 'ArrowRight')).toBe(false);
    host.engine.goTo(1);
    await settled(host);
    expect(await press(host, 'PageUp')).toBe(false);
    expect(pageOf(host)).toBe(1);
  });

  it('are for a field, when the focus is there, and for the app that has taken them', async () => {
    const host = await opened();
    const field = document.createElement('input');
    host.host(5)!.append(field);
    expect(await press(host, 'PageDown', {}, field)).toBe(false);
    const mine = (event: Event) => event.preventDefault();
    host.scroller.addEventListener('keydown', mine, { capture: true });
    await press(host, 'PageDown');
    expect(pageOf(host)).toBe(5);
  });

  it('are for the browser when the pages follow each other', async () => {
    const host = await opened({ scroll: 'vertical' });
    expect(await press(host, 'ArrowRight')).toBe(false);
    expect(await press(host, 'End')).toBe(false);
  });

  it('do nothing after the viewer has gone', async () => {
    const host = await opened();
    const { scroller } = host;
    host.unmount();
    const event = new KeyboardEvent('keydown', { key: 'End', cancelable: true });
    scroller.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(scroller.classList.contains(SWIPING_CLASS)).toBe(false);
  });
});

/** An event of the wheel at a time of its own, in milliseconds. */
async function wheel(
  host: EngineHost,
  deltaY: number,
  time: number,
  init: WheelEventInit = {},
): Promise<boolean> {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'timeStamp', { value: time });
  host.scroller.dispatchEvent(event);
  await settled(host);
  return event.defaultPrevented;
}

describe('The wheel, one page at a time', () => {
  it('turns once for a gesture, and the rest of it moves nothing', async () => {
    const host = await opened();
    const taken = [];
    for (const [index, delta] of [40, 50, 30, 12, 4].entries()) {
      taken.push(await wheel(host, delta, 1000 + index * 16));
    }
    expect(taken).toEqual([true, true, true, true, true]);
    expect(pageOf(host)).toBe(6);
    await wheel(host, 40, 2000);
    expect(pageOf(host)).toBe(7);
    await wheel(host, -40, 2016);
    expect(pageOf(host)).toBe(6);
  });

  it('does not turn with the gesture that has scrolled the page to its end', async () => {
    const host = await openedLarge();
    expect(await wheel(host, 50, 1000)).toBe(false);
    await scrolled(host, endOf(host));
    expect(await wheel(host, 50, 1016)).toBe(false);
    expect(pageOf(host)).toBe(5);
    expect(await wheel(host, 50, 2000)).toBe(true);
    expect(pageOf(host)).toBe(6);
  });

  it('turns also with an event that the browser does not let us stop', async () => {
    const host = await openedLarge();
    await scrolled(host, endOf(host));
    expect(await wheel(host, 100, 1000, { cancelable: false })).toBe(false);
    expect(pageOf(host)).toBe(6);
  });

  it('does not take the rest of a movement that it could not stop for another one', async () => {
    const host = await openedLarge();
    for (const [index, delta] of [40, 50, 30, 20, 12, 8, 6].entries()) {
      await wheel(host, delta, 1000 + index * 50, { cancelable: false });
    }
    await scrolled(host, endOf(host));
    await wheel(host, 5, 1350);
    expect(pageOf(host)).toBe(5);
  });

  it('goes up to the end of the page before', async () => {
    const host = await openedLarge();
    await scrolled(host, 0);
    await wheel(host, -100, 1000);
    expect(pageOf(host)).toBe(4);
    expect(endOf(host) - host.scroller.scrollTop).toBeLessThanOrEqual(1);
  });

  it('counts the lines of a wheel that does not count in pixels', async () => {
    const host = await opened();
    for (const time of [1000, 1060, 1120]) {
      await wheel(host, 3, time, { deltaMode: WheelEvent.DOM_DELTA_LINE });
    }
    expect(pageOf(host)).toBe(8);
  });

  it('leaves to the app what goes past the last page', async () => {
    const host = await opened({ page: 50 });
    expect(await wheel(host, 100, 1000)).toBe(false);
  });

  it.each([
    ['of a zoom', { ctrlKey: true }],
    ['to the side', { deltaX: 80 }],
    ['to the side with a key', { shiftKey: true }],
  ])('leaves a movement %s', async (_, init) => {
    const host = await opened({ wheelZoom: false });
    expect(await wheel(host, 50, 1000, init)).toBe(false);
    expect(pageOf(host)).toBe(5);
  });
});

type At = readonly [x: number, y: number];

function touch(
  host: EngineHost,
  type: string,
  [clientX, clientY]: At,
  init: PointerEventInit = {},
  on: Element = host.scroller,
): void {
  const event = new PointerEvent(type, {
    bubbles: true,
    composed: true,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'touch',
    clientX,
    clientY,
    ...init,
  });
  on.dispatchEvent(event);
}

async function swipe(
  host: EngineHost,
  from: At,
  to: At,
  init: PointerEventInit = {},
  on?: Element,
): Promise<void> {
  touch(host, 'pointerdown', from, init, on);
  touch(host, 'pointerup', to, init, on);
  await settled(host);
}

describe('A finger, one page at a time', () => {
  it('turns the pages to the side', async () => {
    const host = await opened();
    await swipe(host, [300, 100], [240, 110]);
    expect(pageOf(host)).toBe(6);
    await swipe(host, [240, 100], [300, 90]);
    expect(pageOf(host)).toBe(5);
  });

  it.each<[string, At, PointerEventInit]>([
    ['that moves little', [260, 100], {}],
    ['that goes more down than to the side', [240, 140], {}],
    ['that is a mouse', [200, 100], { pointerType: 'mouse' }],
    ['that is the second one', [200, 100], { isPrimary: false }],
  ])('leaves one %s', async (_, to, init) => {
    const host = await opened();
    await swipe(host, [300, 100], to, init);
    expect(pageOf(host)).toBe(5);
  });

  it('leaves one that the browser has taken, or that is another', async () => {
    const host = await opened();
    touch(host, 'pointerdown', [300, 100]);
    touch(host, 'pointercancel', [290, 130]);
    touch(host, 'pointerup', [200, 100]);
    touch(host, 'pointerdown', [300, 100]);
    touch(host, 'pointerup', [200, 100], { pointerId: 2 });
    await settled(host);
    expect(pageOf(host)).toBe(5);
  });

  it('leaves a pinch', async () => {
    const host = await opened();
    touch(host, 'pointerdown', [300, 100]);
    touch(host, 'pointerdown', [400, 100], { pointerId: 2, isPrimary: false });
    touch(host, 'pointerup', [200, 100]);
    await settled(host);
    expect(pageOf(host)).toBe(5);
  });

  it('leaves one that selects the text, and not one that finds a text selected', async () => {
    const host = await opened();
    const text = document.createElement('p');
    text.textContent = 'Some text of the app';
    document.body.append(text);
    touch(host, 'pointerdown', [300, 100]);
    document.getSelection()!.selectAllChildren(text);
    touch(host, 'pointerup', [200, 100]);
    await settled(host);
    expect(pageOf(host)).toBe(5);
    await swipe(host, [300, 100], [200, 100]);
    expect(pageOf(host)).toBe(6);
    text.remove();
  });

  it('moves the page of the app while the browser has zoomed it', async () => {
    const host = await opened();
    const viewport = window.visualViewport!;
    const scale = vi.spyOn(viewport, 'scale', 'get').mockReturnValue(2);
    viewport.dispatchEvent(new Event('resize'));
    expect(host.scroller.classList.contains(SWIPING_CLASS)).toBe(false);
    scale.mockReturnValue(1);
    viewport.dispatchEvent(new Event('resize'));
    expect(host.scroller.classList.contains(SWIPING_CLASS)).toBe(true);
    host.unmount();
    viewport.dispatchEvent(new Event('resize'));
    expect(host.scroller.classList.contains(SWIPING_CLASS)).toBe(false);
  });

  it('scrolls a page that is wider than the window', async () => {
    const host = await opened();
    expect(host.scroller.classList.contains(SWIPING_CLASS)).toBe(true);
    host.give({ zoom: 2 });
    host.sync();
    await settled(host);
    expect(host.scroller.classList.contains(SWIPING_CLASS)).toBe(false);
    await swipe(host, [300, 100], [100, 100]);
    expect(pageOf(host)).toBe(5);
  });

  it('is for the tool of the notes, for a field, and for a page zoomed by the browser', async () => {
    const host = await opened();
    const field = document.createElement('input');
    host.host(5)!.append(field);
    await swipe(host, [300, 100], [100, 100], {}, field);
    expect(pageOf(host)).toBe(5);
    const scale = vi.spyOn(window.visualViewport!, 'scale', 'get').mockReturnValue(2);
    await swipe(host, [300, 100], [100, 100]);
    expect(pageOf(host)).toBe(5);
    scale.mockReturnValue(1);
    host.engine.notes.tool.set('drawing');
    await swipe(host, [300, 100], [100, 100]);
    expect(pageOf(host)).toBe(5);
  });
});
