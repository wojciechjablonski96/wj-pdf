import type { PDFDocumentProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { MAX_ATTACHMENTS } from './attachments';
import { FileDetails } from './file-details';
import { signal } from './signals';

const METADATA = {
  info: { Title: 'One', IsSignaturesPresent: true },
  metadata: null,
  contentLength: 10,
  hasStructTree: false,
};

function fileOf(answers: object = {}) {
  const document = {
    numPages: 2,
    getMetadata: vi.fn(async () => METADATA),
    getPageLabels: vi.fn(async () => ['i', 'ii']),
    getSignatures: vi.fn(async () => [{ id: '5R' }]),
    getDownloadInfo: vi.fn(async () => ({ length: 25 })),
    getAttachments: vi.fn(async () => new Map([['one', { rawFilename: 'one.txt' }]])),
    ...answers,
  };
  return {
    document: document as unknown as PDFDocumentProxy,
    asks: document,
    readDate: () => null,
  };
}

function setUp(first: ReturnType<typeof fileOf> | null = fileOf()) {
  const file = signal(first);
  const warn = vi.fn();
  const details = new FileDetails({ file, warn });
  return { file, warn, details };
}

const settled = () => new Promise((done) => setTimeout(done));

describe('FileDetails', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  const read = async (details: FileDetails) => {
    details.read();
    vi.useRealTimers();
    await settled();
  };

  it('has nothing before it reads', () => {
    const { details } = setUp();

    expect(details.properties()).toBeNull();
    expect(details.pageLabels()).toBeNull();
    expect(details.signatures()).toBeNull();
    expect(details.attachments()).toBeNull();
  });

  it('reads what the file says', async () => {
    const { details, warn } = setUp();

    await read(details);

    expect(details.properties()).toMatchObject({ title: 'One', hasSignatures: true });
    expect(details.pageLabels()).toEqual(['i', 'ii']);
    expect(details.signatures()).toMatchObject([{ id: '5R' }]);
    expect(details.attachments()).toEqual([{ id: 'one', name: 'one.txt', description: null }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads a document once', async () => {
    const one = fileOf();
    const { details } = setUp(one);

    details.read();
    await read(details);

    expect(one.asks.getMetadata).toHaveBeenCalledTimes(1);
  });

  it('reads by itself after two seconds, when no page is drawn', () => {
    const one = fileOf();
    const { details } = setUp(one);

    details.update();
    vi.advanceTimersByTime(1999);
    expect(one.asks.getMetadata).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(one.asks.getMetadata).toHaveBeenCalledTimes(1);
  });

  it('does not wait for a document that is closed', () => {
    const one = fileOf();
    const { details, file } = setUp(one);

    details.update();
    file.set(null);
    details.update();
    vi.advanceTimersByTime(5000);
    details.read();

    expect(one.asks.getMetadata).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('has the size of the server, and then the real one', async () => {
    const info = deferred<{ length: number }>();
    const { details } = setUp(fileOf({ getDownloadInfo: () => info.promise }));

    await read(details);
    expect(details.properties()?.size).toBe(10);

    info.resolve({ length: 25 });
    await settled();
    expect(details.properties()).toMatchObject({ title: 'One', size: 25 });
  });

  it('does not ask for signatures when the file says it has none', async () => {
    const one = fileOf({ getMetadata: async () => ({ ...METADATA, info: {} }) });
    const { details } = setUp(one);

    await read(details);

    expect(one.asks.getSignatures).not.toHaveBeenCalled();
    expect(details.signatures()).toEqual([]);
  });

  const broken = async () => {
    throw new Error('broken');
  };

  it.each([
    ['getMetadata', 'properties', 'properties', { title: null, size: 25 }],
    ['getPageLabels', 'names of the pages', 'pageLabels', []],
    ['getSignatures', 'signatures', 'signatures', []],
    ['getDownloadInfo', 'size', 'properties', { title: 'One', size: 10 }],
    ['getAttachments', 'attachments', 'attachments', []],
  ] as const)('goes on when %s fails, and tells it', async (question, what, name, expected) => {
    const { details, warn } = setUp(fileOf({ [question]: broken }));

    await read(details);

    expect(details[name]()).toMatchObject(expected);
    expect(details.pageLabels()).not.toBeNull();
    expect(details.signatures()).not.toBeNull();
    expect(details.attachments()).not.toBeNull();
    expect(warn.mock.calls).toEqual([
      [`The ${what} of the document cannot be read: Error: broken`],
    ]);
  });

  it.each(['getMetadata', 'getPageLabels', 'getSignatures', 'getDownloadInfo', 'getAttachments'])(
    'keeps nothing of a document that is closed during %s',
    async (question) => {
      const answer = deferred<never>();
      const { details, file, warn } = setUp(fileOf({ [question]: () => answer.promise }));

      await read(details);
      file.set(null);
      answer.reject(new Error('closed'));
      await settled();

      expect(details.properties()).toBeNull();
      expect(details.pageLabels()).toBeNull();
      expect(details.signatures()).toBeNull();
      expect(details.attachments()).toBeNull();
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it('leaves out the attachments that are too many, and tells it', async () => {
    const all = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, i) => [`${i}`, {}] as const);
    const { details, warn } = setUp(fileOf({ getAttachments: async () => new Map(all) }));

    await read(details);

    expect(details.attachments()).toHaveLength(MAX_ATTACHMENTS);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('20000 attachments'));
  });

  it('reads the next document', async () => {
    const { details, file } = setUp();
    await read(details);

    file.set(fileOf({ getPageLabels: async () => ['A', 'B'] }));
    expect(details.pageLabels()).toBeNull();
    await read(details);

    expect(details.pageLabels()).toEqual(['A', 'B']);
  });
});
