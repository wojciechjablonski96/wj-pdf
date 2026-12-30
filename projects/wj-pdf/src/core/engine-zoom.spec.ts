import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';

/** Pages of 800 by 600, with 16 pixels above each. */
const THREE = '/wj-test/three.pdf';
const FIFTY = '/wj-test/fifty.pdf';
const STEP = Math.exp(0.1);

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
