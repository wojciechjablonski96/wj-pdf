import { deferred, type Deferred } from '../../testing/deferred';
import { FakeDocument } from '../../testing/fake-document';
import { WholeCopy } from './whole-copy';

const PAGES = ['one', 'two', 'three', 'four'];
/** The copy has its first text at once: here page 1 is in the DOM. */
const FIRST = { text: 'one', missing: 3 };

const warn = vi.fn<(count: number) => void>();
/** What the browser answers to each `clipboard.write()`. */
let answer: () => Promise<void>;
/** The texts that took the place of the first. */
let written: string[];
let copies: WholeCopy[];

/** As the browser does: it waits for the text, and fails with it. */
async function write([item]: ClipboardItem[]): Promise<void> {
  await answer();
  const blob = await item.getType('text/plain');
  written.push(await blob.text());
}

beforeEach(() => {
  written = [];
  copies = [];
  answer = () => Promise.resolve();
  vi.spyOn(navigator.clipboard, 'write').mockImplementation(write);
});

afterEach(() => {
  copies.forEach((copy) => copy.forget());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  warn.mockClear();
});

function made(source: FakeDocument | null, timeLimit?: number, drawn = () => Promise.resolve()) {
  const copy = new WholeCopy({
    document: () => source?.proxy ?? null,
    drawn,
    missing: warn,
    timeLimit,
  });
  copies.push(copy);
  return copy;
}

const told = (copy: WholeCopy, missing: number) =>
  vi.waitFor(() => expect(copy.state()).toEqual({ isRunning: false, missing }));

const RUNNING = { isRunning: true, missing: 0 };

/** Time for what must not come. */
const later = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('WholeCopy', () => {
  it('writes the text of all the pages, with a line between two', async () => {
    const copy = made(new FakeDocument(['one\n', '', 'th\0ree', 'four']));
    expect(copy.state()).toBeNull();
    copy.start(FIRST);
    expect(copy.state()).toEqual(RUNNING);
    // In the same turn as the key, or the browser refuses.
    expect(navigator.clipboard.write).toHaveBeenCalledOnce();
    await told(copy, 0);
    expect(written).toEqual(['one\nthree\nfour']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads nothing when no page is missing, and says it again the second time', async () => {
    const copy = made(new FakeDocument(['one']));
    copy.start({ text: 'one', missing: 0 });
    await told(copy, 0);
    copy.start({ text: 'one', missing: 0 });
    expect(copy.state()).toBeNull();
    await told(copy, 0);
    expect(navigator.clipboard.write).not.toHaveBeenCalled();
  });

  it('reads one page at a time, after the drawings', async () => {
    const source = new FakeDocument(PAGES);
    source.held.add(1);
    let isDrawn: Deferred<void> = deferred();
    const copy = made(source, undefined, () => isDrawn.promise);
    copy.start(FIRST);
    await later();
    expect(source.asked).toEqual([]);
    isDrawn.resolve();
    await vi.waitFor(() => expect(source.asked).toEqual([0, 1]));
    await later();
    expect(source.asked).toEqual([0, 1]);
    isDrawn = deferred();
    isDrawn.resolve();
    source.release(1);
    await told(copy, 0);
    expect(source.asked).toEqual([0, 1, 2, 3]);
  });

  it('counts a page that cannot be read, and goes on', async () => {
    const source = new FakeDocument(PAGES);
    source.broken.add(1);
    const copy = made(source);
    copy.start(FIRST);
    await told(copy, 1);
    expect(written).toEqual(['one\nthree\nfour']);
    expect(warn).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('counts a page that does not come in time, and stops after two in a row', async () => {
    const source = new FakeDocument([...PAGES, 'five', 'six']);
    source.held.add(1).add(3).add(4);
    const copy = made(source, 200);
    copy.start(FIRST);
    await told(copy, 4);
    expect(written).toEqual(['one\nthree']);
    expect(source.asked).toEqual([0, 1, 2, 3, 4]);
  });

  it('counts a page that is not whole', async () => {
    const copy = made(new FakeDocument(['one', 'x'.repeat(300_000)]));
    copy.start({ text: 'one', missing: 1 });
    await told(copy, 1);
    expect(written).toEqual([`one\n${'x'.repeat(200_000)}`]);
  });

  it('reads no more than 30 million characters', async () => {
    const source = new FakeDocument(Array.from({ length: 160 }, () => 'x'.repeat(200_000)));
    const copy = made(source);
    copy.start({ text: 'x', missing: 159 });
    await told(copy, 10);
    expect(source.asked).toHaveLength(150);
  });
});

describe('WholeCopy, the first text', () => {
  it.each([
    ['refuses', () => Promise.reject(new DOMException('No.', 'NotAllowedError'))],
    [
      'fails at once',
      () => {
        throw new TypeError('No.');
      },
    ],
  ])('stays when the browser %s, and nothing more is read', async (_, refuse) => {
    answer = refuse;
    const source = new FakeDocument(PAGES);
    source.held.add(1);
    const copy = made(source);
    copy.start(FIRST);
    await told(copy, 3);
    expect(warn).toHaveBeenCalledExactlyOnceWith(3);
    source.release(1);
    await later();
    expect(source.asked.length).toBeLessThan(3);
  });

  it('stays in a browser without such a clipboard', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    const copy = made(new FakeDocument(PAGES));
    copy.start(FIRST);
    await told(copy, 3);
    expect(written).toEqual([]);
  });

  it('stays when the pages give no more than it', async () => {
    const source = new FakeDocument(PAGES);
    [0, 1, 2, 3].forEach((index) => source.broken.add(index));
    const copy = made(source);
    copy.start(FIRST);
    await told(copy, 3);
    expect(written).toEqual([]);
  });

  it('is whole when the other pages have no text', async () => {
    const copy = made(new FakeDocument(['one', '', '', '']));
    copy.start(FIRST);
    await told(copy, 0);
    expect(written).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('is replaced also when the focus moves in the page', async () => {
    const source = new FakeDocument(PAGES);
    source.held.add(1);
    const copy = made(source);
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    copy.start(FIRST);
    button.dispatchEvent(new FocusEvent('blur'));
    button.remove();
    expect(copy.state()).toEqual(RUNNING);
    source.release(1);
    await told(copy, 0);
    expect(written).toEqual(['one\ntwo\nthree\nfour']);
  });

  it('stays when the reader leaves the window', async () => {
    const source = new FakeDocument(PAGES);
    source.held.add(1);
    const copy = made(source);
    copy.start(FIRST);
    window.dispatchEvent(new Event('blur'));
    expect(copy.state()).toEqual({ isRunning: false, missing: 3 });
    source.release(1);
    await later();
    expect(written).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('says nothing of a document without text', async () => {
    const copy = made(new FakeDocument(['', '']));
    copy.start({ text: '', missing: 1 });
    expect(copy.state()).toEqual(RUNNING);
    await vi.waitFor(() => expect(copy.state()).toBeNull());
    copy.start({ text: '', missing: 0 });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(copy.state()).toBeNull();
    expect(written).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('WholeCopy, its end', () => {
  function running() {
    const source = new FakeDocument(PAGES);
    source.held.add(1);
    const copy = made(source);
    copy.start(FIRST);
    return { source, copy };
  }

  it.each([
    ['its document is closed', (copy: WholeCopy) => copy.forget()],
    ['something else is copied', () => document.body.dispatchEvent(new Event('copy'))],
    ['something else is cut', () => document.body.dispatchEvent(new Event('cut'))],
  ])('comes when %s', async (_, end) => {
    const { source, copy } = running();
    await vi.waitFor(() => expect(source.asked).toHaveLength(2));
    end(copy);
    expect(copy.state()).toBeNull();
    source.release(1);
    await later();
    expect(copy.state()).toBeNull();
    expect(source.asked).toHaveLength(2);
    expect(written).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('comes with a second one, which goes on', async () => {
    const { source, copy } = running();
    copy.start(FIRST);
    expect(copy.state()).toEqual(RUNNING);
    source.held.clear();
    await told(copy, 0);
    await later();
    expect(written).toEqual(['one\ntwo\nthree\nfour']);
    expect(copy.state()).toEqual({ isRunning: false, missing: 0 });
  });

  it('listens to nothing afterwards', async () => {
    const copy = made(new FakeDocument(PAGES));
    copy.start(FIRST);
    await told(copy, 0);
    window.dispatchEvent(new Event('blur'));
    document.body.dispatchEvent(new Event('copy'));
    expect(copy.state()).toEqual({ isRunning: false, missing: 0 });
  });

  it('does not start without a document', () => {
    const copy = made(null);
    copy.start(FIRST);
    expect(copy.state()).toBeNull();
  });
});
