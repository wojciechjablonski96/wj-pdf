import { GlobalWorkerOptions, version } from 'pdfjs-dist';

import { attachedFiles, blackImage, falseCount } from '../../testing/raw-pdf';
import type { LoaderConfig } from './config';
import { Loader, type LoadState, type WjPdfPasswordRequest, type WjPdfSource } from './loader';

const ASSETS = '/wj-test/pdfjs/';
const SMALL = '/wj-test/small.pdf';
const ENCRYPTED = '/wj-test/encrypted.pdf';
const A4 = { width: (595 * 96) / 72, height: (842 * 96) / 72 };

/** The workers that are running, by address. */
const workers = new Map<Worker, string>();
const NativeWorker = globalThis.Worker;
/** Told of each message of a worker, before pdf.js. */
let heard: (action: unknown) => void = () => undefined;

class CountedWorker extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    workers.set(this, String(url));
    this.addEventListener('message', ({ data }) => heard(data.action));
  }

  override terminate(): void {
    workers.delete(this);
    super.terminate();
  }
}

const loaders: (() => void)[] = [];

function loaderWith(config: Partial<LoaderConfig> = {}): Loader {
  return new Loader({ assets: ASSETS, ...config });
}

/** Loads, and closes at the end of the test. */
function load(loader: Loader, source: WjPdfSource, password?: string | null): () => void {
  const close = loader.load(source, password);
  loaders.push(close);
  return close;
}

async function reach<S extends LoadState['status']>(loader: Loader, status: S) {
  await vi.waitFor(() => expect(loader.state().status).toBe(status), 10_000);
  return loader.state() as Extract<LoadState, { status: S }>;
}

async function failure(source: WjPdfSource, config?: Partial<LoaderConfig>) {
  const loader = loaderWith(config);
  load(loader, source);
  return (await reach(loader, 'failed')).error;
}

async function noWorkers(): Promise<void> {
  await vi.waitFor(() => expect([...workers.values()]).toEqual([]), 10_000);
}

async function bytesOf(url: string): Promise<Uint8Array> {
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

/** Whether page 1 has ink once drawn. */
async function draws({ document: pdf }: Extract<LoadState, { status: 'ready' }>): Promise<boolean> {
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 0.5 });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  return data.some((value, index) => index % 4 === 0 && value < 100);
}

beforeAll(() => {
  globalThis.Worker = CountedWorker;
});

afterAll(() => {
  globalThis.Worker = NativeWorker;
});

afterEach(async () => {
  heard = () => undefined;
  loaders.splice(0).forEach((close) => close());
  await noWorkers();
  GlobalWorkerOptions.workerSrc = '';
  GlobalWorkerOptions.rendererSrc = '';
  GlobalWorkerOptions.workerPort = null;
});

it('Loader opens a document, and says the size of page 1 at 96 pixels an inch', async () => {
  const loader = loaderWith();
  expect(loader.state()).toEqual({ status: 'idle' });
  load(loader, SMALL);
  expect(loader.state()).toEqual({ status: 'loading' });
  const ready = await reach(loader, 'ready');
  expect(ready.document.numPages).toBe(3);
  expect(ready.firstPage.width).toBeCloseTo(A4.width, 3);
  expect(ready.firstPage.height).toBeCloseTo(A4.height, 3);
  expect(await draws(ready)).toBe(true);
});

it.each([
  ['draws an image', 100, true],
  // Without a limit, it took some gigabytes.
  ['leaves out an image of more than 600 million pixels', 24_500, false],
])('Loader %s', async (_, side, isDrawn) => {
  const loader = loaderWith();
  load(loader, blackImage(side, side));
  expect(await draws(await reach(loader, 'ready'))).toBe(isDrawn);
});

describe('Loader, source', () => {
  it.each<[string, () => WjPdfSource | Promise<WjPdfSource>]>([
    ['an address', () => SMALL],
    ['a URL', () => new URL(SMALL, location.href)],
    [
      'a request with headers',
      () => ({ url: '/wj-test/private.pdf', headers: { 'x-key': 'open' } }),
    ],
    ['a blob', async () => URL.createObjectURL(new Blob([(await bytesOf(SMALL)).slice()]))],
  ])('is %s', async (_, source) => {
    const loader = loaderWith();
    load(loader, await source());
    expect((await reach(loader, 'ready')).document.numPages).toBe(3);
  });

  it('is bytes, which the caller can still use', async () => {
    const bytes = await bytesOf(SMALL);
    const { length } = bytes;
    for (let time = 0; time < 2; time++) {
      const loader = loaderWith();
      load(loader, bytes);
      await reach(loader, 'ready');
      expect(bytes.length).toBe(length);
    }
  });

  it('is bytes, which the caller can change at once', async () => {
    const bytes = await bytesOf(SMALL);
    const loader = loaderWith();
    load(loader, bytes);
    bytes.fill(0);
    await vi.waitFor(() => expect(loader.state().status).not.toBe('loading'), 10_000);
    expect(loader.state().status).toBe('ready');
  });

  it('is bytes that were given away: it fails, and does not throw', async () => {
    const bytes = await bytesOf(SMALL);
    structuredClone(bytes, { transfer: [bytes.buffer] });
    expect((await failure(bytes)).cause).toBeInstanceOf(TypeError);
  });

  it.each([
    [true, 'include'],
    [undefined, 'same-origin'],
  ])('is a request with credentials: %s', async (withCredentials, credentials) => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    try {
      const loader = loaderWith();
      load(loader, { url: SMALL, withCredentials });
      await reach(loader, 'ready');
      expect(fetched).toHaveBeenCalledWith(
        new URL(SMALL, location.href),
        expect.objectContaining({ credentials }),
      );
    } finally {
      fetched.mockRestore();
    }
  });

  it('is relative to the base of the page', async () => {
    const base = document.createElement('base');
    base.href = '/wj-test/';
    document.head.append(base);
    try {
      const loader = loaderWith({ assets: 'pdfjs' });
      load(loader, 'small.pdf');
      await reach(loader, 'ready');
    } finally {
      base.remove();
    }
  });
});

describe('Loader, progress', () => {
  it('ends at 1', async () => {
    const loader = loaderWith();
    load(loader, SMALL);
    expect(loader.progress()).toBeNull();
    await vi.waitFor(() => expect(loader.progress()).toBe(1), 10_000);
  });

  it('is the part that has arrived', async () => {
    const { length } = await bytesOf(SMALL);
    const loader = loaderWith();
    load(loader, '/wj-test/interrupted.pdf');
    await reach(loader, 'failed');
    expect(loader.progress()).toBeCloseTo(500 / length, 5);
  });

  it('is told also after the document is open, to who waits for the whole file', async () => {
    const loader = loaderWith();
    load(loader, '/wj-test/slow.pdf');
    const { onArrival } = await reach(loader, 'ready');
    const [arrived, over] = [vi.fn(), vi.fn()];
    onArrival(over)();
    onArrival(arrived);
    await vi.waitUntil(() => arrived.mock.calls.length > 1, { timeout: 10_000 });
    expect(over).not.toHaveBeenCalled();
  });

  it('is unknown when the server does not say the size', async () => {
    const loader = loaderWith();
    load(loader, '/wj-test/unsized.pdf');
    const seen = new Set<number | null>();
    while (loader.state().status === 'loading') {
      seen.add(loader.progress());
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(loader.state().status).toBe('ready');
    expect([...seen].filter((part) => part !== null && part < 1)).toEqual([]);
    expect(seen).toContain(null);
  });
});

describe('Loader, password', () => {
  async function ask(loader: Loader, before?: WjPdfPasswordRequest): Promise<WjPdfPasswordRequest> {
    await vi.waitFor(() => {
      const state = loader.state();
      expect(state.status === 'password' && state.request !== before).toBe(true);
    }, 10_000);
    return (loader.state() as Extract<LoadState, { status: 'password' }>).request;
  }

  it('is asked for, again and again until it is right', async () => {
    const loader = loaderWith();
    load(loader, ENCRYPTED);
    const first = await ask(loader);
    expect(first.reason).toBe('needed');
    first.submit('wrong');
    expect(loader.state().status).toBe('loading');
    const second = await ask(loader, first);
    expect(second.reason).toBe('wrong');
    second.submit('wrong');
    const third = await ask(loader, second);
    expect(third.reason).toBe('wrong');
    third.submit('sesame');
    expect((await reach(loader, 'ready')).document.numPages).toBe(3);
  });

  it('is not asked for when it was given', async () => {
    const loader = loaderWith();
    load(loader, ENCRYPTED, 'sesame');
    const states = new Set<string>();
    while (loader.state().status !== 'ready') {
      states.add(loader.state().status);
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect([...states]).toEqual(['loading']);
  });

  it('is wrong when the one given is wrong', async () => {
    const loader = loaderWith();
    load(loader, ENCRYPTED, 'wrong');
    expect((await ask(loader)).reason).toBe('wrong');
  });

  it('takes the first answer only', async () => {
    const loader = loaderWith();
    load(loader, ENCRYPTED);
    const first = await ask(loader);
    first.submit('wrong');
    const second = await ask(loader, first);
    first.submit('sesame');
    expect(loader.state()).toEqual({ status: 'password', request: second });
  });

  it('is refused to an attachment, and the document stays open', async () => {
    const loader = loaderWith();
    load(loader, attachedFiles([{ key: 'a', name: 'a.txt', text: 'secret' }], true));
    const { document } = await reach(loader, 'ready');
    const cause = await document.getAttachmentContent('a').catch((error: unknown) => error);
    expect(cause).toMatchObject({ name: 'PasswordException' });
    expect(loader.state().status).toBe('ready');
    expect((await document.getPage(1)).pageNumber).toBe(1);
  });

  it('is not taken after closing', async () => {
    const loader = loaderWith();
    const close = load(loader, ENCRYPTED);
    const request = await ask(loader);
    close();
    request.submit('sesame');
    expect(loader.state()).toEqual({ status: 'idle' });
    await noWorkers();
  });
});

describe('Loader, failure', () => {
  it.each<[string, WjPdfSource, object]>([
    ['404', '/wj-test/none.pdf', { kind: 'network', httpStatus: 404 }],
    ['401', '/wj-test/private.pdf', { kind: 'network', httpStatus: 401 }],
    ['no network', 'http://127.0.0.1:1/x.pdf', { kind: 'network', httpStatus: undefined }],
    ['a blob that is gone', 'blob:http://localhost/x', { kind: 'network', httpStatus: undefined }],
    ['a connection that drops', '/wj-test/interrupted.pdf', { kind: 'network' }],
    ['a damaged file', '/wj-test/damaged.pdf', { kind: 'invalid' }],
    ['no bytes', new Uint8Array(), { kind: 'invalid' }],
    ['an address that is not one', 'http://', { kind: 'unknown' }],
    ['a false number of pages', falseCount(1_000_000_000), { kind: 'invalid' }],
  ])('is told: %s', async (_, source, expected) => {
    expect(await failure(source)).toMatchObject(expected);
    await noWorkers();
  });

  it('opens a document with no headers, as an app without strict types can say', async () => {
    const loader = loaderWith();
    load(loader, { url: SMALL, headers: null } as unknown as WjPdfSource);
    await reach(loader, 'ready');
  });

  it('does not tell the query of the address, which can be a key', async () => {
    const error = await failure('/wj-test/private.pdf?token=s3cret#key=s3cret');
    expect(error.message).toContain('/wj-test/private.pdf"');
    expect(error.cause).toMatchObject({ name: 'ResponseException', status: 401 });
    const { message, stack, cause } = error;
    expect(`${message} ${stack} ${JSON.stringify(cause)} ${cause}`).not.toContain('s3cret');
  });

  it('does not tell a user name and a password in the address', async () => {
    const { host } = location;
    const error = await failure(`http://me:s3cret@${host}/wj-test/small.pdf`);
    expect(error.kind).toBe('network');
    expect(error.message).toContain(`//${host}/wj-test/small.pdf`);
    expect(`${error.message} ${JSON.stringify(error.cause)}`).not.toContain('s3cret');
  });

  // The browser refuses it at once, and tells the whole address: when pdf.js is late to listen, that is
  // an unhandled rejection, which goes to the console.
  it('does not ask for a file with a user name and a password in the address', async () => {
    const asked = vi.spyOn(globalThis, 'fetch');
    const { host } = location;
    for (const name of ['me:s3cret', 'me', ':s3cret']) {
      await failure({ url: `http://${name}@${host}/wj-test/small.pdf` });
    }
    expect(asked).not.toHaveBeenCalled();
    asked.mockRestore();
  });

  // The browser would tell what it was given, and each browser in its own words.
  it.each([
    ['address', 'https:[bad?token=s3cret'],
    ['address', { url: '//a.b:99999/?t="s3cret' }],
    ['headers', { url: SMALL, headers: { Authorization: 'Bearer s3cret\nx' } }],
  ])('tells only that it is not valid: %s', async (what, source) => {
    const error = await failure(source);
    expect(error.message).toMatch(
      new RegExp(`^The ${what} of the document (is|are) not valid\\.$`),
    );
    expect(`${error.stack} ${(error.cause as Error).stack}`).not.toContain('s3cret');
  });

  it('is told when the files of pdf.js are of another version', async () => {
    const error = await failure(SMALL, { assets: '/wj-test/old-pdfjs/' });
    expect(error.kind).toBe('version');
    await noWorkers();
  });

  it('does not stop the next document', async () => {
    const loader = loaderWith();
    load(loader, '/wj-test/none.pdf');
    await reach(loader, 'failed');
    load(loader, SMALL);
    expect(loader.state()).toEqual({ status: 'loading' });
    await reach(loader, 'ready');
  });
});

describe('Loader, change of document', () => {
  it('tells nothing of the one that was replaced', async () => {
    const loader = loaderWith();
    const seen: LoadState[] = [];
    const closeFirst = load(loader, '/wj-test/none.pdf');
    load(loader, '/wj-test/stuck.pdf');
    load(loader, ENCRYPTED);
    load(loader, SMALL);
    while (loader.state().status !== 'ready') {
      seen.push(loader.state());
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(new Set(seen.map(({ status }) => status))).toEqual(new Set(['loading']));
    closeFirst();
    expect(loader.state().status).toBe('ready');
  });

  it('stops one that never arrives', async () => {
    const loader = loaderWith();
    const close = load(loader, '/wj-test/stuck.pdf');
    await vi.waitFor(() => expect(workers.size).toBe(2), 10_000);
    close();
    expect(loader.state()).toEqual({ status: 'idle' });
    await noWorkers();
  });

  it.each([
    ['is open', 'GetDoc', SMALL],
    ['needs a password', 'PasswordRequest', ENCRYPTED],
    ['is damaged', 'DocException', '/wj-test/damaged.pdf'],
  ])('tells nothing, and stops, when closed just before it %s', async (_, action, source) => {
    const loader = loaderWith();
    const close = load(loader, source);
    const told = vi.fn(close);
    heard = (message) => message === action && told();
    await vi.waitFor(() => expect(told).toHaveBeenCalled(), 10_000);
    const seen: unknown[] = [];
    await vi.waitFor(
      () => {
        seen.push(loader.state().status, loader.progress());
        expect(workers.size).toBe(0);
      },
      { timeout: 10_000, interval: 1 },
    );
    expect(new Set(seen)).toEqual(new Set(['idle', null]));
  });

  it('leaves only the workers of the open one, after 20', async () => {
    const loader = loaderWith();
    for (let time = 1; time <= 20; time++) {
      load(loader, time % 3 === 0 ? ENCRYPTED : SMALL, 'sesame');
      if (time % 2 === 0) {
        await reach(loader, 'ready');
      }
    }
    await vi.waitFor(() => expect(workers.size).toBe(2), 10_000);
    expect(await draws(await reach(loader, 'ready'))).toBe(true);
  });
});

describe('Loader, workers', () => {
  it('are the one that reads and the one that draws, with their version', async () => {
    const loader = loaderWith();
    load(loader, SMALL);
    await reach(loader, 'ready');
    expect([...workers.values()].map((url) => new URL(url).pathname + new URL(url).search)).toEqual(
      [
        `${ASSETS}build/pdf.worker.min.mjs?v=${version}`,
        `${ASSETS}build/pdf.renderer.min.mjs?v=${version}`,
      ],
    );
  });

  it('do not draw when the app does not want it', async () => {
    const loader = loaderWith({ renderWorker: false });
    load(loader, SMALL);
    expect(await draws(await reach(loader, 'ready'))).toBe(true);
    expect(workers.size).toBe(1);
  });

  it('do not draw, also when something else in the page has set one', async () => {
    GlobalWorkerOptions.rendererSrc = `${ASSETS}build/pdf.renderer.min.mjs`;
    const loader = loaderWith({ renderWorker: false });
    load(loader, SMALL);
    await reach(loader, 'ready');
    expect(workers.size).toBe(1);
  });

  it('may fail to draw: the main thread does it', async () => {
    const loader = loaderWith({ assets: '/wj-test/no-renderer/' });
    load(loader, SMALL);
    expect(await draws(await reach(loader, 'ready'))).toBe(true);
    expect(workers.size).toBe(1);
  });

  it('are those already set in the page, with a warning', async () => {
    const set = new URL(`${ASSETS}build/pdf.worker.mjs`, location.href).href;
    GlobalWorkerOptions.workerSrc = set;
    const warn = vi.fn();
    const loader = loaderWith({ warn });
    load(loader, SMALL);
    await reach(loader, 'ready');
    expect([...workers.values()]).toContain(set);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(set));
  });

  it('are not the shared one of the page, which stays open', async () => {
    const shared = new Worker(`${ASSETS}build/pdf.worker.mjs`, { type: 'module' });
    GlobalWorkerOptions.workerPort = shared;
    const loader = loaderWith();
    load(loader, SMALL);
    load(loader, SMALL);
    await reach(loader, 'ready');
    // Its own two, and the shared one.
    await vi.waitFor(() => expect(workers.size).toBe(3), 10_000);
    loaders.splice(0).forEach((close) => close());
    await vi.waitFor(() => expect([...workers.keys()]).toEqual([shared]), 10_000);
    shared.terminate();
  });
});
