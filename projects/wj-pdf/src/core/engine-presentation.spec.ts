import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { FalseScreen } from '../../testing/false-screen';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';

/** 50 pages of 800 by 600. */
const FIFTY = '/wj-test/fifty.pdf';
/** One of them, as large as a window of 1000 by 700 can have it. */
const WHOLE = 700 / 600;

const hosts: EngineHost[] = [];
let screen: FalseScreen;
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

beforeEach(() => {
  screen = new FalseScreen();
});

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  vi.restoreAllMocks();
  document.getSelection()?.removeAllRanges();
});

async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: FIFTY, zoom: 1, page: 5, ...inputs });
  host.mount();
  await host.until(() => expect(host.engine.status()).toBe('ready'));
  await settled(host);
  return host;
}

async function presented(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = await opened(inputs);
  await present(host);
  return host;
}

async function present(host: EngineHost): Promise<void> {
  const start = host.engine.present();
  await expect(start).resolves.toBe(true);
  await settled(host);
}

async function stopped(host: EngineHost): Promise<void> {
  host.engine.stopPresenting();
  await settled(host);
}

async function given(host: EngineHost, inputs: Partial<EngineInputs>): Promise<void> {
  host.give(inputs);
  host.sync();
  await settled(host);
}

const pageOf = (host: EngineHost) => host.engine.readerPlace()?.page;

const seen = (host: EngineHost) =>
  host.engine
    .pages()
    .filter((page) => !page.isBeside)
    .map((page) => page.index + 1);

async function press(host: EngineHost, key: string, on: Element = host.scroller): Promise<void> {
  on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await settled(host);
}

/** A press and a click in the middle of the window, or where it is asked. */
async function click(
  host: EngineHost,
  init: PointerEventInit = {},
  on: Element = host.scroller,
  from: PointerEventInit = init,
): Promise<MouseEvent> {
  const { left, top } = host.scroller.getBoundingClientRect();
  const all = { bubbles: true, cancelable: true, composed: true, detail: 1 };
  const at = { clientX: left + 500, clientY: top + 350 };
  on.dispatchEvent(new PointerEvent('pointerdown', { ...all, ...at, ...from }));
  const down = new MouseEvent('mousedown', { ...all, ...at, ...init });
  on.dispatchEvent(down);
  on.dispatchEvent(new PointerEvent('click', { ...all, ...at, ...init }));
  await settled(host);
  return down;
}

describe('Engine, the presentation', () => {
  it('goes back to the place in the row of pages', async () => {
    const host = await opened({ scroll: 'horizontal', page: 9 });
    const { scrollLeft } = host.scroller;
    await present(host);
    expect(host.engine.isRow()).toBe(false);
    await stopped(host);
    expect([host.engine.isRow(), host.scroller.scrollLeft]).toEqual([true, scrollLeft]);
  });

  it('shows one page as large as the window, with nothing around it', async () => {
    const host = await presented();
    expect(host.engine.presenting()).toBe(true);
    expect(seen(host)).toEqual([5]);
    expect(host.engine.effectiveZoom()).toBeCloseTo(WHOLE, 5);
    const page = host.host(5)!.getBoundingClientRect();
    const window = host.scroller.getBoundingClientRect();
    expect(page.height).toBeCloseTo(window.height, 0);
    expect(page.top).toBeCloseTo(window.top, 0);
    expect(host.scroller.scrollHeight).toBe(host.scroller.clientHeight);
    expect(host.scroller.clientWidth).toBe(1000);
    expect(getComputedStyle(host.scroller).backgroundColor).toBe('rgb(0, 0, 0)');
  });

  it('shows two of them with a spread', async () => {
    const host = await presented({ spread: 'odd' });
    expect(seen(host)).toEqual([5, 6]);
    await press(host, 'ArrowRight');
    expect(seen(host)).toEqual([7, 8]);
  });

  it('goes back to where the reader was, whatever they have seen', async () => {
    const host = await opened({ zoom: 2 });
    host.scroller.scrollTo(300, host.scroller.scrollTop + 700);
    await settled(host);
    const { scrollTop, scrollLeft } = host.scroller;
    const place = host.engine.readerPlace();
    await present(host);
    host.engine.goTo(30);
    await settled(host);
    expect(pageOf(host)).toBe(30);
    await stopped(host);
    expect(host.engine.effectiveZoom()).toBe(2);
    expect(host.engine.readerPlace()).toEqual(place);
    expect(Math.abs(host.scroller.scrollTop - scrollTop)).toBeLessThanOrEqual(1);
    expect(Math.abs(host.scroller.scrollLeft - scrollLeft)).toBeLessThanOrEqual(1);
  });

  it('comes back to the side also when the window gets its size later', async () => {
    const host = await opened({ zoom: 2 });
    host.scroller.scrollTo(500, host.scroller.scrollTop);
    await settled(host);
    await present(host);
    host.resize(1500, 900);
    await settled(host);
    await stopped(host);
    host.resize(1000, 700);
    await settled(host);
    expect(Math.abs(host.scroller.scrollLeft - 500)).toBeLessThanOrEqual(1);
  });

  it('comes back to the same column at a zoom that the app has set meanwhile', async () => {
    const host = await opened({ zoom: 2 });
    host.scroller.scrollTo(400, host.scroller.scrollTop);
    await settled(host);
    await present(host);
    await given(host, { zoom: 3 });
    await stopped(host);
    expect(Math.abs(host.scroller.scrollLeft - 600)).toBeLessThanOrEqual(1);
  });

  it('forgets the side that it cannot reach when the reader zooms', async () => {
    const host = await opened({ zoom: 2 });
    host.scroller.scrollTo(500, host.scroller.scrollTop);
    await settled(host);
    await present(host);
    await given(host, { zoom: 0.5 });
    await stopped(host);
    expect(host.scroller.scrollLeft).toBe(0);
    await given(host, { zoom: 2 });
    host.resize(990, 700);
    await settled(host);
    expect(host.scroller.scrollLeft).toBeLessThan(450);
  });

  it('turns with the keys also from its buttons, but not with the space bar', async () => {
    const host = await presented();
    const holder = document.createElement('div');
    holder.className = 'wj-pdf-presentation-buttons';
    const button = holder.appendChild(document.createElement('button'));
    host.viewer.prepend(holder);
    for (const [key, page] of [
      ['ArrowRight', 6],
      ['PageDown', 7],
      [' ', 7],
      ['End', 50],
    ] as const) {
      await press(host, key, button);
      expect(pageOf(host)).toBe(page);
    }
    await stopped(host);
    await press(host, 'Home', button);
    expect(pageOf(host)).toBe(5);
  });

  it('never writes the zoom, not even with Ctrl and the wheel', async () => {
    const host = await presented();
    const zoomed = host.told('zoomChanged').length;
    const wheel = new WheelEvent('wheel', {
      deltaY: -100,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    host.scroller.dispatchEvent(wheel);
    await settled(host);
    // The app is not zoomed either.
    expect(wheel.defaultPrevented).toBe(true);
    expect(host.told('zoomChanged')).toHaveLength(zoomed);
    expect(host.engine.effectiveZoom()).toBeCloseTo(WHOLE, 5);
    await stopped(host);
    expect(host.engine.effectiveZoom()).toBe(1);
  });

  it('shows at the end the scroll and the zoom that the app has set meanwhile', async () => {
    const host = await presented();
    await press(host, 'ArrowRight');
    await given(host, { zoom: 0.5, scroll: 'page' });
    expect([pageOf(host), seen(host)]).toEqual([6, [6]]);
    expect(host.engine.effectiveZoom()).toBeCloseTo(WHOLE, 5);
    await stopped(host);
    expect([host.engine.effectiveZoom(), seen(host)]).toEqual([0.5, [5]]);
  });

  it('is not moved by a whole page that the app asks for meanwhile', async () => {
    const host = await presented();
    await press(host, 'ArrowRight');
    await given(host, { zoom: 'page-fit' });
    expect(pageOf(host)).toBe(6);
    await stopped(host);
    expect(pageOf(host)).toBe(5);
  });

  it.each([
    ['ArrowDown', 6],
    ['ArrowUp', 4],
    ['ArrowRight', 6],
    ['PageUp', 4],
    [' ', 6],
    ['End', 50],
  ])('turns with %s', async (key, page) => {
    const host = await presented();
    await press(host, key);
    expect(pageOf(host)).toBe(page);
  });

  it('goes on while another document loads, and ends with an error', async () => {
    const host = await presented();
    host.give({ src: '/wj-test/three.pdf' });
    host.sync();
    expect(host.engine.presenting()).toBe(true);
    await host.until(() => expect(host.engine.status()).toBe('ready'));
    await settled(host);
    expect([host.engine.presenting(), pageOf(host)]).toEqual([true, 1]);
    await press(host, 'ArrowRight');
    host.give({ src: '/wj-test/no-such-file.pdf' });
    host.sync();
    await host.until(() => expect(host.engine.status()).toBe('failed'));
    host.sync();
    expect(host.engine.presenting()).toBe(false);
    expect(screen.top).toBeNull();
  });

  it('stays on the page of the new document at the end', async () => {
    const host = await presented();
    host.give({ src: '/wj-test/three.pdf' });
    host.sync();
    await host.until(() => expect(host.engine.status()).toBe('ready'));
    await settled(host);
    await press(host, 'ArrowRight');
    await stopped(host);
    expect(pageOf(host)).toBe(2);
  });

  it('does not begin without a document', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.mount();
    expect(host.engine.canPresent()).toBe(true);
    await expect(host.engine.present()).resolves.toBe(false);
    expect(screen.asked).toBe(0);
  });

  it('ends with the viewer', async () => {
    const host = await presented();
    host.unmount();
    expect(host.engine.presenting()).toBe(false);
    await vi.waitFor(() => expect(screen.top).toBeNull());
  });
});

describe('A click in the presentation', () => {
  it('goes on by one page, and does nothing on the last one', async () => {
    const host = await presented({ page: 49 });
    await click(host);
    expect(pageOf(host)).toBe(50);
    await click(host);
    expect(pageOf(host)).toBe(50);
  });

  it('is of the browser before and after it', async () => {
    const host = await opened({ scroll: 'page' });
    await click(host);
    expect(pageOf(host)).toBe(5);
    await present(host);
    await stopped(host);
    await click(host);
    expect(pageOf(host)).toBe(5);
  });

  it('turns also when it is the second of two, and selects no word', async () => {
    const host = await presented();
    expect((await click(host)).defaultPrevented).toBe(false);
    expect((await click(host, { detail: 2 })).defaultPrevented).toBe(true);
    expect(pageOf(host)).toBe(7);
  });

  it('is not the one of another button, nor the end of a drag', async () => {
    const host = await presented();
    await click(host, { button: 1 });
    await click(host, {}, host.scroller, { clientX: 100, clientY: 100 });
    expect(pageOf(host)).toBe(5);
  });

  it('is of the app when the app has taken it', async () => {
    const host = await presented();
    const take = (event: Event) => event.preventDefault();
    host.host(5)!.addEventListener('click', take);
    await click(host, {}, host.host(5)!);
    expect(pageOf(host)).toBe(5);
  });

  it('follows a link, and writes in a field', async () => {
    const host = await presented();
    const page = host.host(5)!;
    const links = page.appendChild(document.createElement('div'));
    links.className = 'wj-pdf-links';
    const link = links.appendChild(document.createElement('a'));
    const field = page.appendChild(document.createElement('input'));
    await click(host, {}, link);
    await click(host, {}, field);
    expect(pageOf(host)).toBe(5);
  });

  it('ends a selection of the text without turning', async () => {
    const host = await presented();
    const text = host.host(5)!.appendChild(document.createElement('p'));
    text.textContent = 'some words';
    const { left, top } = host.scroller.getBoundingClientRect();
    const init = { bubbles: true, clientX: left + 500, clientY: top + 350 };
    text.dispatchEvent(new PointerEvent('pointerdown', init));
    document.getSelection()!.selectAllChildren(text);
    text.dispatchEvent(new PointerEvent('click', { ...init, cancelable: true }));
    await settled(host);
    expect(pageOf(host)).toBe(5);
    // The next one takes the selection away, as everywhere, and turns.
    await click(host);
    expect(pageOf(host)).toBe(6);
  });

  it('selects a note, and is of a tool in hand', async () => {
    const host = await presented();
    host.engine.notes.add({ ...NEW.text, page: 5, x: 200, y: 200 });
    await settled(host);
    const { x, y, width, height } = host
      .host(5)!
      .querySelector('.wj-pdf-notes > *')!
      .getBoundingClientRect();
    await click(host, { clientX: x + width / 2, clientY: y + height / 2 });
    expect(pageOf(host)).toBe(5);
    host.engine.notes.tool.set('drawing');
    await settled(host);
    await click(host);
    expect(pageOf(host)).toBe(5);
  });

  it('is not taken by the hand', async () => {
    const host = await presented({ pointerTool: 'hand' });
    expect(host.scroller.classList.contains('wj-pdf-hand')).toBe(false);
    await click(host);
    expect(pageOf(host)).toBe(6);
  });
});
