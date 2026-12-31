import { deferred } from '../../testing/deferred';
import { closeFiles, openFile } from '../../testing/open-file';
import { attachedFiles } from '../../testing/raw-pdf';
import { Attachments, toAttachments, type FileWithAttachments } from './attachments';

const FILES = [
  { key: 'a', name: '../../evil.exe', description: 'First', text: 'one' },
  { key: 'b', text: 'two' },
  { key: 'c', name: 'gone.txt' },
];

describe('toAttachments', () => {
  it('has the names that the reader can see and save', () => {
    const raw = new Map([
      ['1', { rawFilename: 'a\u202Eb.txt', filename: 'a\u202Eb.txt', description: ' For\nyou ' }],
      ['2', { rawFilename: '', filename: 'unnamed', description: '' }],
      ['3', {}],
    ]);
    expect(toAttachments(raw)).toEqual([
      { id: '1', name: 'ab.txt', description: 'For you' },
      { id: '2', name: 'attachment', description: null },
      { id: '3', name: 'attachment', description: null },
    ]);
  });

  it('is empty when there are none', () => {
    expect(toAttachments(null)).toEqual([]);
  });
});

describe('Attachments', () => {
  let saved: { readonly name: string; readonly file: Blob }[];
  let attachments: Attachments;

  beforeEach(() => {
    attachments = new Attachments();
    saved = [];
    let file: Blob;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      file = blob as Blob;
      return 'blob:test/1';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: unknown) {
      saved.push({ name: (this as HTMLAnchorElement).download, file });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeFiles();
  });

  const textOf = (data: Uint8Array | null) => data && new TextDecoder().decode(data);

  it('gives the bytes, as many times as they are asked for', async () => {
    const file = await openFile(attachedFiles(FILES));
    expect(textOf(await attachments.read(file, 'a'))).toBe('one');
    expect(textOf(await attachments.read(file, 'a'))).toBe('one');
    expect(textOf(await attachments.read(file, 'b'))).toBe('two');
  });

  it('gives nothing for what is not there', async () => {
    const file = await openFile(attachedFiles(FILES));
    expect(await attachments.read(file, 'c')).toBeNull();
    expect(await attachments.read(file, 'z')).toBeNull();
    expect(await attachments.download(file, 'z')).toBe(false);
    expect(saved).toEqual([]);
  });

  it('gives nothing when the document has none', async () => {
    expect(await attachments.read(await openFile(attachedFiles([])), 'a')).toBeNull();
  });

  it('saves it with its name, without folders, and never opens it', async () => {
    const file = await openFile(attachedFiles(FILES));
    expect(await attachments.download(file, 'a')).toBe(true);
    expect(saved[0].name).toBe('evil.exe');
    expect(saved[0].file.type).toBe('application/octet-stream');
    expect(await saved[0].file.text()).toBe('one');
  });

  it('saves it with the name of the app', async () => {
    const file = await openFile(attachedFiles(FILES));
    await attachments.download(file, 'a', 'mine.bin');
    expect(saved[0].name).toBe('mine.bin');
  });

  it('fails when it needs a password, and the others too', async () => {
    const file = await openFile(attachedFiles(FILES, true));
    await expect(attachments.read(file, 'a')).rejects.toMatchObject({
      name: 'WjPdfError',
      kind: 'password',
    });
    await expect(attachments.download(file, 'b')).rejects.toMatchObject({ kind: 'password' });
  });

  /** A document that answers when the test says so. */
  function slowFile() {
    const closing = new AbortController();
    const content = deferred<Uint8Array>();
    const getAttachmentContent = vi.fn(() => content.promise);
    const raw = { rawFilename: 'a.txt', filename: 'a.txt', description: '' };
    const file = {
      closed: closing.signal,
      document: {
        getAttachments: async () => new Map([['a', raw] as const, ['b', raw] as const]),
        getAttachmentContent,
      },
    } as FileWithAttachments;
    return { file, content, getAttachmentContent, close: () => closing.abort(new Error('closed')) };
  }

  it('saves it once, however many times it is asked for meanwhile', async () => {
    const { file, content, getAttachmentContent } = slowFile();
    const first = attachments.download(file, 'a');
    expect(attachments.download(file, 'a')).toBe(first);
    const other = attachments.download(file, 'b');
    content.resolve(new Uint8Array([1]));
    expect(await Promise.all([first, other])).toEqual([true, true]);
    expect(getAttachmentContent.mock.calls).toEqual([['a'], ['b']]);
    expect(saved).toHaveLength(2);

    await attachments.download(file, 'a');
    expect(saved).toHaveLength(3);
  });

  it('gives nothing when the document is closed meanwhile', async () => {
    const { file, close } = slowFile();
    const read = attachments.read(file, 'a');
    const download = attachments.download(file, 'a');
    close();
    expect(await read).toBeNull();
    expect(await download).toBe(false);
    expect(saved).toEqual([]);
  });

  it('can be asked for again after it failed', async () => {
    const { file, content, getAttachmentContent } = slowFile();
    const first = attachments.download(file, 'a');
    content.reject(new Error('broken'));
    await expect(first).rejects.toMatchObject({ kind: 'unknown', message: 'broken' });
    getAttachmentContent.mockResolvedValue(new Uint8Array([1]));
    expect(await attachments.download(file, 'a')).toBe(true);
  });
});
