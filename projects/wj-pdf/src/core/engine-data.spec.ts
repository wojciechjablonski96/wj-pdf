import { EngineHost } from '../../testing/engine-host';
import type { EngineInputs } from './engine';

const SMALL = '/wj-test/small.pdf';
/** With the password "sesame". */
const ENCRYPTED = '/wj-test/encrypted.pdf';
const LOCKED = { url: '/wj-test/private.pdf?key=secret', headers: { 'x-key': 'open' } };

const hosts: EngineHost[] = [];

function mounted(inputs: Partial<EngineInputs> = {}): EngineHost {
  const host = new EngineHost();
  hosts.push(host);
  host.give(inputs);
  host.mount();
  return host;
}

const reach = (host: EngineHost, status: string) =>
  host.until(() => expect(host.engine.status()).toBe(status));

async function original(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  return new Uint8Array(await response.arrayBuffer());
}

/** The names of the files that are given to the reader. */
let saved: string[];

beforeEach(() => {
  saved = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: unknown) {
    saved.push((this as HTMLAnchorElement).download);
  });
});

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Engine, the bytes of the file', () => {
  it('are those of the file, without asking for it again', async () => {
    const bytes = await original(SMALL);
    const { engine } = await ready({ src: SMALL });
    const request = vi.spyOn(globalThis, 'fetch');
    expect(await engine.getData()).toEqual(bytes);
    expect(request).not.toHaveBeenCalled();
    // The document is still good after that.
    expect(await engine.getData()).toEqual(bytes);
  });

  it('are those that the app gave, or that needed a header or a password', async () => {
    const bytes = await original(SMALL);
    const given = await ready({ src: bytes });
    expect(await given.engine.getData()).toEqual(bytes);
    const locked = await ready({ src: LOCKED });
    expect(await locked.engine.getData()).toEqual(bytes);
    const encrypted = await ready({ src: ENCRYPTED, password: 'sesame' });
    // Still protected.
    expect(await encrypted.engine.getData()).toEqual(await original(ENCRYPTED));
  });

  it('are none without a document, or when it is closed meanwhile', async () => {
    const host = mounted();
    expect(await host.engine.getData()).toBeNull();
    host.give({ src: SMALL });
    expect(await host.engine.getData()).toBeNull();
    await reach(host, 'ready');
    const data = host.engine.getData();
    host.give({ src: ENCRYPTED });
    expect(await data).toBeNull();
  });

  it('are none when the viewer goes away', async () => {
    const host = await ready({ src: SMALL });
    const data = host.engine.getData();
    host.unmount();
    expect(await data).toBeNull();
  });

  it('fail when the connection was lost', async () => {
    const { engine } = await ready({ src: '/wj-test/ranges.pdf' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const failure = engine.download().catch((error: unknown) => error);
    expect(engine.downloading()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await failure).toMatchObject({ name: 'WjPdfError', kind: 'network' });
    expect(engine.downloading()).toBe(false);
    expect(saved).toEqual([]);
  });
});

describe('Engine, download', () => {
  it('gives the file with the name of its address, or with that of the app', async () => {
    const { engine } = await ready({ src: LOCKED });
    expect(await engine.download()).toBe(true);
    expect(await engine.download('')).toBe(true);
    expect(await engine.download('My report.pdf')).toBe(true);
    expect(saved).toEqual(['private.pdf', 'private.pdf', 'My report.pdf']);
  });

  it('gives nothing without a document', async () => {
    const { engine } = mounted();
    const result = engine.download();
    expect(engine.downloading()).toBe(false);
    expect(await result).toBe(false);
    expect(saved).toEqual([]);
  });
});

async function ready(inputs: Partial<EngineInputs>): Promise<EngineHost> {
  const host = mounted(inputs);
  await reach(host, 'ready');
  return host;
}
