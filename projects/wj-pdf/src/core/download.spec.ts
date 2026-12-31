import { deferred } from '../../testing/deferred';
import type { OpenFile } from './document-data';
import { Download } from './download';

const BYTES = new Uint8Array([37, 80, 68, 70]);

describe('Download', () => {
  let download: Download;
  /** What was given to the reader. */
  let saved: { readonly name: string; readonly file: Blob }[];
  let revoke: ReturnType<typeof vi.fn<(url: string) => void>>;

  function openFile() {
    const closing = new AbortController();
    const arrived = deferred<{ length: number }>();
    const file: OpenFile = {
      closed: closing.signal,
      onArrival: () => () => undefined,
      document: { getData: async () => BYTES, getDownloadInfo: () => arrived.promise },
    };
    return { file, close: () => closing.abort(), arrive: () => arrived.resolve({ length: 4 }) };
  }

  beforeEach(() => {
    download = new Download();
    saved = [];
    const blobs = new Map<string, Blob>();
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      const url = `blob:test/${blobs.size}`;
      blobs.set(url, blob as Blob);
      return url;
    });
    revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: unknown) {
      const { href, download: name } = this as HTMLAnchorElement;
      saved.push({ name, file: blobs.get(href)! });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gives the file with its name, and its type', async () => {
    const { file, arrive } = openFile();
    const result = download.start(file, 'report.pdf');
    expect(download.isRunning()).toBe(true);
    expect(saved).toHaveLength(0);
    arrive();
    expect(await result).toBe(true);
    expect(download.isRunning()).toBe(false);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('report.pdf');
    expect(saved[0].file.type).toBe('application/pdf');
    expect(new Uint8Array(await saved[0].file.arrayBuffer())).toEqual(BYTES);
  });

  it('gives one file, however many times it is asked for meanwhile', async () => {
    const { file, arrive } = openFile();
    const first = download.start(file, 'first.pdf');
    expect(download.start(file, 'second.pdf')).toBe(first);
    arrive();
    await first;
    expect(saved.map(({ name }) => name)).toEqual(['first.pdf']);
    expect(await download.start(file, 'third.pdf')).toBe(true);
    expect(saved.map(({ name }) => name)).toEqual(['first.pdf', 'third.pdf']);
  });

  it('gives what is made of the file, beside the file as it is', async () => {
    const { file, arrive } = openFile();
    const made = deferred<Uint8Array>();
    const plain = download.start(file, 'plain.pdf');
    const write = vi.fn(() => made.promise);
    const first = download.start(file, 'made.pdf', write);
    expect(first).not.toBe(plain);
    expect(download.start(file, 'again.pdf', write)).toBe(first);
    expect(download.start(file, 'again.pdf')).toBe(plain);
    arrive();
    expect(await plain).toBe(true);
    expect(download.isRunning()).toBe(true);
    made.resolve(new Uint8Array([1, 2]));
    expect(await first).toBe(true);
    expect(download.isRunning()).toBe(false);
    expect(write).toHaveBeenCalledOnce();
    expect(saved.map(({ name }) => name)).toEqual(['plain.pdf', 'made.pdf']);
    expect(new Uint8Array(await saved[1].file.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  it('says that it failed when nothing can be made, and can start again', async () => {
    const { file } = openFile();
    const failed = download.start(file, 'made.pdf', () => Promise.reject(new Error('no room')));
    await expect(failed).rejects.toThrow('no room');
    expect(download.isRunning()).toBe(false);
    expect(await download.start(file, 'made.pdf', async () => null)).toBe(false);
    expect(saved).toEqual([]);
    expect(await download.start(file, 'made.pdf', async () => BYTES)).toBe(true);
  });

  it('gives nothing when the document is closed, and the next document is not kept waiting', async () => {
    const [old, next] = [openFile(), openFile()];
    const first = download.start(old.file, 'old.pdf');
    old.close();
    const second = download.start(next.file, 'next.pdf');
    expect(await first).toBe(false);
    expect(download.isRunning()).toBe(true);
    next.arrive();
    expect(await second).toBe(true);
    expect(download.isRunning()).toBe(false);
    expect(saved.map(({ name }) => name)).toEqual(['next.pdf']);
  });

  it('is over also when it fails', async () => {
    const { file } = openFile();
    const document = { ...file.document, getDownloadInfo: () => Promise.reject(new Error('no')) };
    await expect(download.start({ ...file, document }, 'a.pdf')).rejects.toThrow('no');
    expect(download.isRunning()).toBe(false);
    expect(saved).toHaveLength(0);
  });

  it('frees the memory of the file, when the browser has had the time to read it', async () => {
    vi.useFakeTimers();
    const { file, arrive } = openFile();
    arrive();
    await download.start(file, 'report.pdf');
    await vi.advanceTimersByTimeAsync(59_000);
    expect(revoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test/0');
  });
});
