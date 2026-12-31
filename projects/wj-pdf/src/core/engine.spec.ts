import { GlobalWorkerOptions } from 'pdfjs-dist';

import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';
import type { WjPdfError } from './errors';
import { computed } from './signals';
import { resolveViewerTexts } from './texts';

const SMALL = '/wj-test/small.pdf';
const FIFTY = '/wj-test/fifty.pdf';
/** With the password "sesame". */
const ENCRYPTED = '/wj-test/encrypted.pdf';

const NativeWorker = globalThis.Worker;
/** The workers that are running. */
const workers = new Set<Worker>();
/** How many parsing workers were started: one for each document. */
let started = 0;

class CountedWorker extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    workers.add(this);
    started += String(url).includes('pdf.worker') ? 1 : 0;
  }

  override terminate(): void {
    workers.delete(this);
    super.terminate();
  }
}

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  globalThis.Worker = CountedWorker;
  removeStyles = await addStyles();
});

afterAll(() => {
  globalThis.Worker = NativeWorker;
  removeStyles();
});

beforeEach(() => {
  started = 0;
});

afterEach(async () => {
  hosts.splice(0).forEach((host) => host.unmount());
  vi.restoreAllMocks();
  await noWorkers();
  GlobalWorkerOptions.workerSrc = '';
  GlobalWorkerOptions.rendererSrc = '';
});

const noWorkers = () => vi.waitFor(() => expect(workers.size).toBe(0), 10_000);

function created(inputs: Partial<EngineInputs> = {}): EngineHost {
  const host = new EngineHost();
  hosts.push(host);
  host.give(inputs);
  return host;
}

function mounted(inputs: Partial<EngineInputs> = {}): EngineHost {
  const host = created(inputs);
  host.mount();
  return host;
}

const reach = (host: EngineHost, status: string) =>
  host.until(() => expect(host.engine.status()).toBe(status));

/** Longer than a load, to see that nothing begins. */
async function nothingStarts(host: EngineHost): Promise<void> {
  const before = started;
  await frames(10);
  host.sync();
  expect(started).toBe(before);
}

describe('Engine, state and events', () => {
  it('tells of a document that opens', async () => {
    const host = mounted({ src: SMALL });
    const { engine } = host;
    expect([engine.status(), engine.pageCount(), engine.contentHeight()]).toEqual([
      'loading',
      0,
      0,
    ]);
    await reach(host, 'ready');
    expect([engine.pageCount(), engine.error(), engine.progress()]).toEqual([3, null, 1]);
    expect(host.events).toEqual([['loaded', { pageCount: 3 }]]);
  });

  it('tells of a document that fails', async () => {
    const host = mounted({ src: '/wj-test/damaged.pdf' });
    await reach(host, 'failed');
    expect(host.engine.error()?.kind).toBe('invalid');
    expect(host.events).toEqual([['failed', host.engine.error() as WjPdfError]]);
    expect(host.engine.pages()).toEqual([]);
  });

  it('asks for a password, and says when it is wrong', async () => {
    const host = mounted({ src: ENCRYPTED });
    await reach(host, 'password');
    host.requests[0].submit('open');
    await host.until(() => expect(host.requests).toHaveLength(2));
    host.requests[1].submit('sesame');
    await reach(host, 'ready');
    expect(host.events).toEqual([
      ['passwordRequired', 'needed'],
      ['passwordRequired', 'wrong'],
      ['loaded', { pageCount: 3 }],
    ]);
  });

  it('closes the document when there is no source any more', async () => {
    const host = mounted({ src: SMALL });
    await reach(host, 'ready');
    host.give({ src: null });
    expect(host.engine.status()).toBe('idle');
    await noWorkers();
  });

  it('opens a document that failed again, through no source', async () => {
    const host = mounted({ src: '/wj-test/damaged.pdf' });
    await reach(host, 'failed');
    host.give({ src: '/wj-test/damaged.pdf' });
    await nothingStarts(host);
    host.give({ src: null });
    host.give({ src: '/wj-test/damaged.pdf' });
    expect(host.engine.status()).toBe('loading');
    await reach(host, 'failed');
    expect(started).toBe(2);
  });

  it('does not open the same content again', async () => {
    const host = mounted({ src: { url: SMALL } });
    host.give({ src: { url: SMALL, headers: {} } });
    await reach(host, 'ready');
    host.give({ src: new URL(SMALL, document.baseURI) });
    host.give({ src: SMALL, zoom: 2 });
    expect(host.engine.status()).toBe('ready');
    await nothingStarts(host);
    expect(started).toBe(1);
  });
});

describe('Engine, password', () => {
  it('opens with the password given with the source', async () => {
    const host = mounted({ src: ENCRYPTED, password: 'sesame' });
    await reach(host, 'ready');
    expect(host.told('passwordRequired')).toEqual([]);
  });

  it('answers with the password given when the document asks', async () => {
    const host = mounted({ src: ENCRYPTED });
    await reach(host, 'password');
    host.give({ password: 'sesame' });
    await reach(host, 'ready');
    expect(started).toBe(1);
  });

  it('opens again with the password given while loading, without leaving the page', async () => {
    const host = mounted({ src: ENCRYPTED, page: 3 });
    host.give({ password: 'sesame' });
    await reach(host, 'ready');
    expect(host.events).toEqual([['loaded', { pageCount: 3 }]]);
    await frames(3);
    host.sync();
    expect(host.scroller.scrollTop).toBeGreaterThan(1000);
  });

  it('keeps for the next source a password given when nothing asks', async () => {
    const host = mounted({ src: SMALL });
    await reach(host, 'ready');
    host.give({ password: 'sesame' });
    expect(host.engine.status()).toBe('ready');
    host.give({ src: '/wj-test/damaged.pdf' });
    await reach(host, 'failed');
    host.give({ password: 'open' });
    expect(host.engine.status()).toBe('failed');
    host.give({ password: 'sesame' });
    await nothingStarts(host);
    host.give({ src: ENCRYPTED });
    await reach(host, 'ready');
    expect(host.told('passwordRequired')).toEqual([]);
  });

  it('does not take null for an answer', async () => {
    const host = mounted({ src: ENCRYPTED, password: 'open' });
    host.give({ password: null });
    await reach(host, 'password');
    expect(started).toBe(1);
    expect(host.told('passwordRequired')).toEqual(['wrong']);
    host.give({ password: 'sesame' });
    await reach(host, 'ready');
  });
});

describe('Engine, life', () => {
  it('starts nothing before it is attached', async () => {
    const screen = vi.spyOn(globalThis, 'matchMedia');
    const listeners = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const observers = vi.spyOn(ResizeObserver.prototype, 'observe');
    const host = created({ src: SMALL, page: 2, zoom: 'page-width' });
    host.engine.goTo(2);
    host.engine.keepPlace();
    await nothingStarts(host);
    expect(host.watchCount).toBe(0);
    [screen, listeners, observers].forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect([host.engine.status(), started]).toEqual(['idle', 0]);
  });

  it('can be called where signals are followed, without being followed', async () => {
    const host = created({ src: SMALL });
    const { engine, scroller } = host;
    document.body.append(scroller);
    let detach: () => void = () => undefined;
    const calls = [
      () => (detach = engine.attach(scroller)),
      () =>
        engine.update({
          src: FIFTY,
          password: null,
          page: 2,
          zoom: 2,
          scroll: 'vertical',
          spread: 'none',
          rotation: 0,
          wheelZoom: true,
          textLinks: false,
          pointerTool: 'text',
          pageColors: null,
          linkToPage: String,
          noteLayer: () => 'Notes',
          noteKind: (kind) => kind,
          noteTexts: resolveViewerTexts,
          printOptions: () => [],
        }),
      () => engine.goTo(3),
      () => engine.keepPlace(),
    ].map((call) =>
      computed(() => {
        call();
        return {};
      }),
    );
    const results = calls.map((call) => call());
    await reach(host, 'ready');
    host.resize(500, 300);
    host.give({ zoom: 3 });
    await frames(3);
    host.sync();
    expect(calls.map((call, index) => call() === results[index])).toEqual([true, true, true, true]);
    detach();
    scroller.remove();
  });

  it('stops everything it has started', async () => {
    const removed = vi.spyOn(EventTarget.prototype, 'removeEventListener');
    const disconnected = vi.spyOn(ResizeObserver.prototype, 'disconnect');
    const host = mounted({ src: SMALL });
    await reach(host, 'ready');
    host.unmount();
    expect(host.watchCount).toBe(0);
    expect(disconnected).toHaveBeenCalledOnce();
    expect(removed.mock.calls.map(([name]) => name)).toEqual(
      expect.arrayContaining(['scroll', 'wheel', 'change']),
    );
    expect([host.engine.status(), host.engine.pages().length]).toEqual(['idle', 0]);
    await noWorkers();
  });

  it.each([
    ['loads', '/wj-test/stuck.pdf', 'loading'],
    ['asks for a password', ENCRYPTED, 'password'],
    ['draws', '/wj-test/heavy.pdf', 'ready'],
  ])('leaves nothing behind while it %s', async (_, src, status) => {
    const canvases: HTMLCanvasElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((name: string) => {
      const element = create(name);
      if (element instanceof HTMLCanvasElement) {
        canvases.push(element);
      }
      return element;
    });
    const host = mounted({ src });
    await reach(host, status);
    if (status === 'ready') {
      await host.until(() => expect(canvases.length).toBeGreaterThan(0));
    }
    const events = [...host.events];
    host.unmount();
    host.requests.forEach((request) => request.submit('sesame'));
    await noWorkers();
    await frames(10);
    host.flush();
    expect(host.events).toEqual(events);
    expect(canvases.every(({ width }) => width === 0)).toBe(true);
  });

  it('opens the same source at the same page when it is attached again', async () => {
    const host = created({ src: FIFTY, page: 41 });
    host.engine.goTo(20);
    host.mount();
    await reach(host, 'ready');
    host.engine.goTo(3);
    host.sync();
    host.unmount();
    host.mount();
    expect(host.engine.status()).toBe('loading');
    await reach(host, 'ready');
    await frames(3);
    host.sync();
    expect(host.scroller.scrollTop).toBe(40 * 616);
    expect(host.told('loaded')).toHaveLength(2);
    expect(host.told('pageChanged')).toEqual([20, 3]);
  });

  it('only remembers what it is told after it is detached', async () => {
    const host = mounted({ src: SMALL });
    await reach(host, 'ready');
    host.unmount();
    host.give({ src: FIFTY });
    host.engine.goTo(20);
    host.engine.keepPlace();
    await nothingStarts(host);
    expect(host.engine.status()).toBe('idle');
    host.mount();
    await reach(host, 'ready');
    expect(host.told('pageChanged')).toEqual([20]);
  });

  it('is not stopped by the end of an older attach', () => {
    const { engine, scroller } = created({ src: SMALL });
    const detach = engine.attach(scroller);
    detach();
    const detachAgain = engine.attach(scroller);
    detach();
    expect(engine.status()).toBe('loading');
    detachAgain();
    expect(engine.status()).toBe('idle');
  });

  it('tells nothing before the first inputs', () => {
    const host = new EngineHost();
    hosts.push(host);
    host.mount();
    expect(host.events).toEqual([]);
  });

  it('keeps a goTo that came before the first inputs', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.engine.goTo(20);
    host.mount();
    host.give({ src: FIFTY });
    await reach(host, 'ready');
    expect(host.told('pageChanged')).toEqual([20]);
  });

  it('opens one document when it is attached twice at the start', async () => {
    const host = mounted({ src: FIFTY });
    host.unmount();
    host.mount();
    await reach(host, 'ready');
    expect(host.told('loaded')).toEqual([{ pageCount: 50 }]);
    expect(started).toBe(1);
  });
});

it('Engine opens again a source that the app changed inside', async () => {
  const headers = { 'x-key': 'wrong' };
  const src = { url: '/wj-test/private.pdf', headers };
  const host = mounted({ src });
  await reach(host, 'failed');
  headers['x-key'] = 'open';
  host.give({ src });
  await reach(host, 'ready');
});

it('Engines do not wake each other', async () => {
  const one = mounted({ src: SMALL });
  const other = mounted({ src: FIFTY });
  await Promise.all([reach(one, 'ready'), reach(other, 'ready')]);
  await frames(5);
  one.sync();
  other.sync();
  const { acts, events } = other;
  const before = [...events];
  one.give({ zoom: 2, page: 2 });
  one.sync();
  one.give({ src: null });
  one.sync();
  other.sync();
  expect(other.acts).toBe(acts);
  expect(events).toEqual(before);
});
