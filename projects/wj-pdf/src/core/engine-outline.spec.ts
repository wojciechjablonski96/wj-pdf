import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { textPages } from '../../testing/raw-pdf';

/** The space above each page, and the height of a page, in CSS pixels. */
const SPACE = 16;
const HEIGHT = (800 * 96) / 72;
const WINDOW = 700;

const LINES = (page: number) =>
  [[page === 9 ? 'a needle' : 'nothing', '10 0 0 10 40 400']] as [string, string][];
const FILE = textPages(Array.from({ length: 12 }, (_, i) => LINES(i + 1)));
const ITEMS = [
  { title: 'start', dest: [0, { name: 'Fit' }], items: [] },
  { title: 'middle', dest: [4, { name: 'XYZ' }, 0, 400, null], items: [] },
  { title: 'also there', dest: [4, { name: 'XYZ' }, 0, 200, null], items: [] },
];

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  hosts.splice(0).forEach((host) => host.unmount());
});

async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const topOf = (page: number, position = 0) => (page - 1) * (HEIGHT + SPACE) + position * HEIGHT;
const documentOf = (host: EngineHost) =>
  (host.engine as unknown as { document: () => PDFDocumentProxy }).document();

/** A viewer whose document has the outline above. */
async function opened(): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: FILE });
  host.mount();
  await host.until(() => expect(host.told('loaded')).toHaveLength(1));
  vi.spyOn(documentOf(host), 'getOutline').mockResolvedValue(ITEMS as never);
  await settled(host);
  return host;
}

async function loaded(host: EngineHost) {
  const { outline } = host.engine;
  outline.load();
  await host.until(() => expect(outline.pageOf(outline.entries()[0])).toBe(1));
  return outline.entries();
}

/** The pages do not come any more, except when the test wants. */
async function heldPage(host: EngineHost, page: number) {
  const held = await documentOf(host).getPage(page);
  const answer = deferred<PDFPageProxy>();
  vi.spyOn(documentOf(host), 'getPage').mockReturnValue(answer.promise);
  return () => answer.resolve(held);
}

describe('Engine, the outline', () => {
  it('goes where an entry says, and marks it', async () => {
    const host = await opened();
    const [start, middle, other] = await loaded(host);
    const { outline } = host.engine;
    expect(outline.current()).toBe(start);
    outline.goTo(other);
    await host.until(() => expect(host.told('pageChanged')).toEqual([5]));
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - topOf(5, 0.75))).toBeLessThan(2);
    expect(outline.current()).toBe(other);
    host.scroller.scrollTop = topOf(7);
    await settled(host);
    expect(outline.current()).toBe(other);
    host.scroller.scrollTop = topOf(5, 0.1);
    await settled(host);
    // The page changed: what was followed no longer counts.
    expect(outline.current()).toBe(middle);
  });

  it('reads the outline of a real document without one', async () => {
    const host = await opened();
    vi.restoreAllMocks();
    host.engine.outline.load();
    await host.until(() => expect(host.engine.outline.status()).toBe('ready'));
    expect(host.engine.outline.entries()).toEqual([]);
  });

  it('can be asked before the viewer is in the page, and ends with it', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.engine.outline.load();
    host.give({ src: FILE });
    expect(host.engine.outline.status()).toBe('idle');
    host.mount();
    await host.until(() => expect(host.engine.outline.status()).toBe('ready'));
    host.unmount();
    expect(host.engine.outline.status()).toBe('idle');
  });

  it('is forgotten when the reader looks for a hit', async () => {
    const host = await opened();
    const [, middle] = await loaded(host);
    const { search, outline } = host.engine;
    search.query.set('needle');
    await host.until(() => expect(search.status()).toBe('done'));
    const arrive = await heldPage(host, 5);
    outline.goTo(middle);
    vi.restoreAllMocks();
    search.next();
    arrive();
    await host.until(() => expect(host.told('pageChanged')).toEqual([9]));
    await pause(1100);
    await settled(host);
    expect(host.told('pageChanged')).toEqual([9]);
    expect(outline.current()?.title).not.toBe('middle');
  });

  it('does not take the reader away from a hit that is not found yet', async () => {
    const host = await opened();
    const [, middle] = await loaded(host);
    const { search, outline } = host.engine;
    const arrive = await heldPage(host, 5);
    outline.goTo(middle);
    // Its page is not read yet: the move of the search waits, and the older one must not end it.
    search.query.set('needle');
    search.next();
    vi.restoreAllMocks();
    arrive();
    await host.until(() => expect(host.told('pageChanged').at(-1)).toBe(9));
    expect(host.told('pageChanged')).toEqual([9]);
    expect(host.scroller.scrollTop).toBeLessThan(topOf(9, 0.5) + WINDOW);
  });

  it.each<[string, (host: EngineHost) => void, number]>([
    ['the app goes to a page', ({ engine }) => engine.goTo(2), 2],
    ['the reader looks for a hit', ({ engine }) => engine.search.next(), 9],
  ])('is forgotten before its page is known, when %s', async (_, move, page) => {
    const host = await opened();
    const { search, outline } = host.engine;
    search.query.set('needle');
    await host.until(() => expect(search.status()).toBe('done'));
    const proxy = documentOf(host);
    const items = [{ title: 'far', dest: [{ num: 1, gen: 0 }, { name: 'Fit' }], items: [] }];
    vi.spyOn(proxy, 'getOutline').mockResolvedValue(items as never);
    const answer = deferred<number>();
    vi.spyOn(proxy, 'getPageIndex').mockReturnValue(answer.promise);
    outline.load();
    await host.until(() => expect(outline.entries()).toHaveLength(1));
    outline.goTo(outline.entries()[0]);
    move(host);
    answer.resolve(6);
    await host.until(() => expect(outline.pageOf(outline.entries()[0])).toBe(7));
    await settled(host);
    await settled(host);
    expect(host.told('pageChanged')).toEqual([page]);
  });

  it('wins over a search that has not found yet', async () => {
    const host = await opened();
    const [, middle] = await loaded(host);
    const { search, outline } = host.engine;
    search.query.set('needle');
    search.next();
    outline.goTo(middle);
    await host.until(() => expect(search.status()).toBe('done'));
    await settled(host);
    expect(host.told('pageChanged')).toEqual([5]);
  });
});
