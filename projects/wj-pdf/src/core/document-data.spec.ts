import { deferred } from '../../testing/deferred';
import { dataOf, fileNameOf, type OpenFile } from './document-data';
import { WjPdfError } from './errors';

const BYTES = new Uint8Array([37, 80, 68, 70]);

describe('dataOf', () => {
  let closing: AbortController;
  let arrivals: Set<() => void>;
  let arrived: ReturnType<typeof deferred<void>>;
  let getData: ReturnType<typeof vi.fn<() => Promise<Uint8Array>>>;
  let file: OpenFile;

  beforeEach(() => {
    vi.useFakeTimers();
    closing = new AbortController();
    arrivals = new Set();
    arrived = deferred<void>();
    getData = vi.fn(async () => BYTES);
    file = {
      closed: closing.signal,
      onArrival: (act) => {
        arrivals.add(act);
        return () => arrivals.delete(act);
      },
      document: { getData, getDownloadInfo: async () => (await arrived.promise, { length: 4 }) },
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the bytes, and asks for them only when the whole file is here', async () => {
    const data = dataOf(file);
    await vi.advanceTimersByTimeAsync(1000);
    expect(getData).not.toHaveBeenCalled();
    arrived.resolve();
    expect(await data).toBe(BYTES);
    expect(getData).toHaveBeenCalledOnce();
    expect(arrivals.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits for a slow file, as long as something arrives', async () => {
    const data = dataOf(file);
    for (let second = 0; second < 100; second += 20) {
      await vi.advanceTimersByTimeAsync(20_000);
      arrivals.forEach((arrive) => arrive());
    }
    arrived.resolve();
    expect(await data).toBe(BYTES);
  });

  it('fails when nothing arrives for 30 seconds, and does not ask for the bytes later', async () => {
    const failure = dataOf(file).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(30_000);
    const error = await failure;
    expect(error).toBeInstanceOf(WjPdfError);
    expect((error as WjPdfError).kind).toBe('network');
    arrived.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(getData).not.toHaveBeenCalled();
    expect(arrivals.size).toBe(0);
  });

  it('gives nothing when the document is closed, before or meanwhile', async () => {
    const meanwhile = dataOf(file);
    closing.abort();
    expect(await meanwhile).toBeNull();
    expect(await dataOf(file)).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    arrived.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(getData).not.toHaveBeenCalled();
  });

  it('gives nothing when the document is closed while its bytes are read', async () => {
    const reading = deferred<Uint8Array>();
    getData.mockReturnValue(reading.promise);
    arrived.resolve();
    const data = dataOf(file);
    await vi.advanceTimersByTimeAsync(0);
    expect(getData).toHaveBeenCalledOnce();
    closing.abort();
    expect(await data).toBeNull();
    // pdf.js rejects what was asked to a document that is closed.
    reading.reject(new Error('Transport destroyed'));
    await vi.advanceTimersByTimeAsync(0);
  });

  it('gives an error of ours when pdf.js fails', async () => {
    getData.mockRejectedValue(new Error('no memory'));
    arrived.resolve();
    await expect(dataOf(file)).rejects.toMatchObject({ name: 'WjPdfError', kind: 'unknown' });
  });
});

describe('fileNameOf', () => {
  it.each([
    ['/files/report.pdf', 'report.pdf'],
    ['report.PDF', 'report.PDF'],
    ['/files/my%20report.pdf?key=secret#page=2', 'my report.pdf'],
    ['/files/report?name=other.pdf', 'document.pdf'],
    ['/files/.pdf', 'document.pdf'],
    ['/files/', 'document.pdf'],
    ['/files/100%.pdf', 'document.pdf'],
    ['/files/relaz%C3%AEone%20%28%E6%97%A5%E6%9C%AC%29.pdf', 'relazîone (日本).pdf'],
    // Written by who made the link: a folder, a letter that is not seen, one that turns the others.
    ['/files/x%2F..%2Fevil.pdf', 'document.pdf'],
    ['/files/x%5Cevil.pdf', 'document.pdf'],
    ['/files/a.exe%00.pdf', 'document.pdf'],
    ['/files/invoice%E2%80%AEfdp.exe.pdf', 'document.pdf'],
    ['blob:https://example.com/4f0c', 'document.pdf'],
    ['https://', 'document.pdf'],
  ])('of %s is %s', (address, name) => {
    expect(fileNameOf(address)).toBe(name);
  });

  it('reads every kind of source', () => {
    expect(fileNameOf({ url: '/a/report.pdf', headers: {} })).toBe('report.pdf');
    expect(fileNameOf(new URL('https://example.com/report.pdf'))).toBe('report.pdf');
    expect(fileNameOf(BYTES)).toBe('document.pdf');
    expect(fileNameOf(null)).toBe('document.pdf');
  });
});
