import type { PDFDocumentProxy } from 'pdfjs-dist';

import { deferred, type Deferred } from '../../testing/deferred';
import type { Target } from './destinations';
import { MAX_ENTRIES, Outline, type WjPdfOutlineEntry } from './outline';
import { MAX_ADDRESSES, MAX_TITLES } from './outline-budget';
import type { Anchor } from './place';
import { computed, signal, untracked } from './signals';

/** An entry as pdf.js gives it. */
interface Item {
  readonly title?: unknown;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly count?: number;
  readonly dest?: unknown;
  readonly url?: unknown;
  readonly unsafeUrl?: string;
  readonly action?: string;
  readonly items?: readonly Item[];
}

/** An entry that goes to a page, from 1. */
const to = (page: number, title = `to ${page}`, items: readonly Item[] = []): Item => ({
  title,
  dest: [{ num: page, gen: 0 }, { name: 'XYZ' }, 0, 100, null],
  items,
});

/** Another object at each move, as in `Place`. */
const newMark = (): Anchor => ({ index: 0, down: 0, across: 0, above: 0, beside: 0 });

/** A document with an outline. The test decides when each answer arrives. */
class Source {
  /** The references asked for, in order. */
  readonly asked: number[] = [];
  /** Pages, from 1, that wait for the test. */
  readonly held = new Map<number, Deferred<void>>();
  items: () => Promise<readonly Item[] | null>;

  readonly proxy = {
    numPages: 50,
    getOutline: () => this.items(),
    getDestination: async (name: string) => this.names[name] ?? null,
    getPageIndex: async ({ num }: { num: number }) => {
      this.asked.push(num);
      await this.held.get(num)?.promise;
      if (num > 50) {
        throw new Error('Not a page.');
      }
      return num - 1;
    },
  } as unknown as PDFDocumentProxy;

  constructor(
    items: readonly Item[] | null,
    private readonly names: Record<string, unknown> = {},
  ) {
    this.items = async () => items;
  }

  hold(page: number): Deferred<void> {
    const gate = deferred<void>();
    this.held.set(page, gate);
    return gate;
  }
}

/** An outline with its reader, who goes where they are brought. */
class Reader {
  readonly document = signal<PDFDocumentProxy | null>(null);
  readonly page = signal(1);
  readonly warned: string[] = [];
  /** The pages where the reader was brought, from 1. */
  readonly followed: number[] = [];
  /** Whether the reader arrives at once. If not, the test calls `arrive`. */
  isQuick = true;
  arrive: () => void = () => undefined;
  left = 0;
  readonly outline: Outline;
  private place = newMark();
  /** How many moves were said to go nowhere, or to be over. */
  ended = 0;

  constructor(source: Source | null, timeLimit?: number) {
    this.document.set(source?.proxy ?? null);
    this.outline = new Outline({
      document: this.document,
      place: { mark: () => this.place, page: computed(() => this.page()) },
      leave: () => {
        this.left++;
        this.outline.forgetMove();
        return () => this.ended++;
      },
      follow: (_, { index }: Target, arrived) => {
        this.followed.push(index + 1);
        this.arrive = () => {
          this.scrollTo(index + 1);
          arrived();
        };
        if (this.isQuick) {
          this.arrive();
        }
      },
      warn: (message) => this.warned.push(message),
      timeLimit,
    });
  }

  open(source: Source | null): void {
    this.document.set(source?.proxy ?? null);
    this.outline.update();
  }

  scrollTo(page: number): void {
    this.place = newMark();
    this.page.set(page);
    this.outline.pageChanged();
  }

  load(): void {
    this.outline.load();
    this.outline.update();
  }

  /** Everything is read, also the pages. */
  async ready(): Promise<void> {
    this.load();
    await until(() => {
      expect(this.outline.status()).toBe('ready');
      expect(entriesOf(this.outline).map((entry) => this.outline.pageOf(entry))).not.toContain(
        undefined,
      );
    });
  }

  get current(): string | undefined {
    return this.outline.current()?.title;
  }
}

const until = (check: () => void) => vi.waitFor(check, { interval: 5 });
const pause = (time = 20) => new Promise((resolve) => setTimeout(resolve, time));

/** All the entries, parents before children. */
function entriesOf(outline: Outline): WjPdfOutlineEntry[] {
  const all = (entries: readonly WjPdfOutlineEntry[]): WjPdfOutlineEntry[] =>
    entries.flatMap((entry) => [entry, ...all(entry.children)]);
  return all(untracked(outline.entries));
}

async function readerOf(
  items: readonly Item[] | null,
  names?: Record<string, unknown>,
): Promise<Reader> {
  const reader = new Reader(new Source(items, names));
  await reader.ready();
  return reader;
}

describe('Outline, reading', () => {
  it('reads nothing before it is asked', async () => {
    const source = new Source([to(1)]);
    const items = vi.spyOn(source, 'items');
    const reader = new Reader(source);
    reader.outline.update();
    await pause();
    expect(items).not.toHaveBeenCalled();
    expect(reader.outline.status()).toBe('idle');
    reader.load();
    expect(reader.outline.status()).toBe('loading');
    reader.load();
    await until(() => expect(reader.outline.status()).toBe('ready'));
    reader.load();
    expect(items).toHaveBeenCalledTimes(1);
  });

  it('is idle without a document, and reads the next one by itself', async () => {
    const reader = new Reader(null);
    reader.load();
    expect(reader.outline.status()).toBe('idle');
    reader.open(new Source([to(3, 'first')]));
    expect(reader.outline.status()).toBe('loading');
    await until(() => expect(entriesOf(reader.outline)[0]?.title).toBe('first'));
    reader.document.set(new Source([to(3, 'second')]).proxy);
    // Also before `update`.
    expect(reader.outline.entries()).toEqual([]);
    reader.outline.update();
    await until(() => expect(entriesOf(reader.outline)[0]?.title).toBe('second'));
    reader.open(null);
    expect(reader.outline.status()).toBe('idle');
    expect(reader.outline.entries()).toEqual([]);
  });

  it('gives what the file says of each entry', async () => {
    const { outline } = await readerOf([
      { title: ' Part\n  one ', bold: true, count: 1, items: [{ title: 'inside', italic: true }] },
      { title: 'closed', count: -1, items: [{ title: 'hidden' }] },
      { title: 'zero', count: 0, items: [{ title: 'hidden' }] },
      { title: 'without', count: 4, items: [] },
      { title: 12 },
      { title: 'x'.repeat(2000) },
    ]);
    const entries = outline.entries();
    expect(entries.map(({ title }) => title.slice(0, 10))).toEqual([
      'Part one',
      'closed',
      'zero',
      'without',
      '',
      'xxxxxxxxxx',
    ]);
    expect(entries.map(({ open }) => open)).toEqual([true, false, false, false, false, false]);
    expect(entries[0]).toMatchObject({ bold: true, italic: false, url: null });
    expect(entries[0].children[0]).toMatchObject({ title: 'inside', bold: false, italic: true });
    expect(entries[5].title).toHaveLength(500);
  });

  it('has no entries when the document has no outline', async () => {
    const reader = await readerOf(null);
    expect(reader.outline.entries()).toEqual([]);
    expect(reader.outline.current()).toBeNull();
    expect(reader.warned).toEqual([]);
  });

  it('says when it fails, without secrets, and tries again when asked', async () => {
    const source = new Source([to(1)]);
    const items = source.items;
    source.items = () => Promise.reject(new Error('no https://a.example/b?key=secret'));
    const reader = new Reader(source);
    reader.load();
    await until(() => expect(reader.outline.status()).toBe('failed'));
    expect(reader.warned).toEqual([expect.stringContaining('https://a.example/b')]);
    expect(reader.warned[0]).not.toContain('secret');
    source.items = items;
    reader.load();
    await until(() => expect(reader.outline.status()).toBe('ready'));
  });

  it('forgets what comes for a document that is closed', async () => {
    const answer = deferred<readonly Item[]>();
    const source = new Source(null);
    source.items = () => answer.promise;
    const reader = new Reader(source);
    reader.load();
    reader.open(null);
    answer.reject(new Error('closed'));
    await pause();
    expect(reader.outline.status()).toBe('idle');
    expect(reader.warned).toEqual([]);
  });

  it('leaves out what is over the limit, the deepest first', async () => {
    const many = Array.from({ length: MAX_ENTRIES }, () => to(2));
    const reader = await readerOf([to(1, 'parent', [to(3, 'child')]), ...many.slice(1)]);
    expect(reader.outline.entries()).toHaveLength(MAX_ENTRIES);
    expect(reader.outline.entries()[0].children).toEqual([]);
    expect(reader.warned).toEqual([expect.stringContaining(String(MAX_ENTRIES))]);
  });

  it('cuts the titles when all together they are too long', async () => {
    const count = MAX_TITLES / 500;
    const long = Array.from({ length: count + 2 }, () => ({ title: 'x'.repeat(600) }));
    const reader = await readerOf([...long, { title: 'short' }]);
    const lengths = reader.outline.entries().map(({ title }) => title.length);
    expect(lengths.slice(count - 1)).toEqual([500, 80, 80, 5]);
    expect(reader.warned).toEqual([expect.stringContaining('titles')]);
  });

  it('leaves out the addresses when all together they are too long', async () => {
    const url = `https://a.example/${'x'.repeat(7982)}`;
    const count = MAX_ADDRESSES / 8000;
    const reader = await readerOf(Array.from({ length: count + 2 }, () => ({ title: 'a', url })));
    const { entries } = reader.outline;
    expect(entries().filter((entry) => entry.url === url)).toHaveLength(count);
    expect(entries().at(-1)?.url).toBeNull();
    expect(reader.warned).toEqual([expect.stringContaining('addresses')]);
  });
});

describe('Outline, the page of an entry', () => {
  it.each<[string, Item, number | null, string | null]>([
    ['a reference', to(7), 7, null],
    ['a number', { dest: [4, { name: 'Fit' }] }, 5, null],
    ['a name', { dest: 'chapter' }, 9, null],
    ['a name that is not there', { dest: 'nothing' }, null, null],
    ['a page that is not there', to(60), null, null],
    ['nothing', {}, null, null],
    ['an action', { action: 'NextPage' }, null, null],
    ['an address', { url: 'https://a.example/b' }, null, 'https://a.example/b'],
    ['an address and a place', { ...to(7), url: 'https://a.example' }, null, 'https://a.example/'],
    ['an address that is refused', { url: 'javascript:alert(1)' }, null, null],
    ['an address with a password', { url: 'https://a:b@c.example' }, null, null],
    ['the address that pdf.js refused', { unsafeUrl: 'https://a.example' }, null, null],
  ])('knows %s', async (_, item, page, url) => {
    const names = { chapter: [{ num: 9, gen: 0 }, { name: 'Fit' }] };
    const { outline } = await readerOf([item], names);
    const [entry] = outline.entries();
    expect(outline.pageOf(entry)).toBe(page);
    expect(entry.url).toBe(url);
  });

  it('asks once for each page, and shows the titles meanwhile', async () => {
    const source = new Source([to(3), to(3, 'again', [to(4)]), { title: 'nowhere' }]);
    const gate = source.hold(4);
    const reader = new Reader(source);
    reader.load();
    await until(() => expect(reader.outline.status()).toBe('ready'));
    await pause();
    const [first, , last] = reader.outline.entries();
    // All together: with half of them, the current entry would be wrong.
    expect(reader.outline.pageOf(first)).toBeUndefined();
    expect(reader.outline.pageOf(last)).toBeNull();
    expect(reader.outline.current()).toBeNull();
    gate.resolve();
    await until(() => expect(reader.outline.pageOf(first)).toBe(3));
    expect(reader.outline.entries()[0]).toBe(first);
    expect(source.asked).toEqual([3, 4]);
  });

  it('uses the pages known after the time limit', async () => {
    const source = new Source([to(3), to(4)]);
    const gate = source.hold(4);
    const reader = new Reader(source, 30);
    reader.load();
    await until(() => expect(reader.warned).toHaveLength(1));
    const [known, late] = reader.outline.entries();
    expect(reader.outline.pageOf(known)).toBe(3);
    expect(reader.outline.pageOf(late)).toBeUndefined();
    gate.resolve();
    await pause();
    reader.outline.goTo(late);
    await until(() => expect(reader.followed).toEqual([4]));
  });

  it('knows nothing of an entry of another document', async () => {
    const reader = await readerOf([to(3)]);
    const [old] = reader.outline.entries();
    reader.open(new Source([to(4)]));
    await reader.ready();
    expect(reader.outline.pageOf(old)).toBeNull();
    reader.outline.goTo(old);
    await pause();
    expect(reader.followed).toEqual([]);
  });
});

describe('Outline, the current entry', () => {
  it.each([
    [1, undefined],
    [2, 'one'],
    [4, 'one'],
    [10, 'three'],
    [12, 'three.one'],
    [15, 'three.two'],
    [50, 'three.two'],
  ])('on page %i is %s', async (page, title) => {
    const reader = await readerOf([
      to(10, 'three', [to(10, 'three.one'), to(15, 'three.two')]),
      { title: 'nowhere' },
      to(2, 'one'),
      to(60, 'no page'),
    ]);
    reader.scrollTo(page);
    expect(reader.current).toBe(title);
  });

  it('is the one that was followed, until the page changes', async () => {
    const reader = await readerOf([to(10, 'a'), to(10, 'b')]);
    reader.outline.goTo(reader.outline.entries()[1]);
    expect(reader.current).toBe('b');
    reader.scrollTo(10);
    expect(reader.current).toBe('b');
    reader.scrollTo(11);
    reader.scrollTo(10);
    expect(reader.current).toBe('a');
  });

  it('changes when the reader arrives, and not before', async () => {
    const reader = await readerOf([to(1, 'a'), to(10, 'b'), to(10, 'c')]);
    reader.isQuick = false;
    reader.outline.goTo(reader.outline.entries()[2]);
    expect(reader.current).toBe('a');
    reader.arrive();
    expect(reader.current).toBe('c');
  });
});

describe('Outline, going to an entry', () => {
  /** The pages are not known yet, and those of the first two entries do not come. */
  async function waiting(timeLimit?: number) {
    const source = new Source([to(5), to(6), { title: 'nowhere' }, to(60)]);
    const gates = [source.hold(5), source.hold(6), source.hold(60)];
    const reader = new Reader(source, timeLimit);
    reader.load();
    await until(() => expect(reader.outline.status()).toBe('ready'));
    return { reader, gates, entries: reader.outline.entries() };
  }

  it('forgets the other moves at once, and goes when the page is known', async () => {
    const { reader, gates, entries } = await waiting();
    reader.outline.goTo(entries[0]);
    expect(reader.left).toBe(1);
    await pause();
    expect(reader.followed).toEqual([]);
    gates[0].resolve();
    await until(() => expect(reader.followed).toEqual([5]));
  });

  it('goes only to the last one', async () => {
    const { reader, gates, entries } = await waiting();
    reader.outline.goTo(entries[0]);
    reader.outline.goTo(entries[1]);
    gates[0].resolve();
    await pause();
    gates[1].resolve();
    await until(() => expect(reader.followed).toEqual([6]));
  });

  it.each<[string, (reader: Reader) => void]>([
    ['the reader scrolls', (reader) => reader.scrollTo(2)],
    ['something else moves the reader', (reader) => reader.outline.forgetMove()],
    ['the document closes', (reader) => reader.open(null)],
  ])('forgets it when %s', async (_, change) => {
    const { reader, gates, entries } = await waiting();
    reader.outline.goTo(entries[0]);
    change(reader);
    gates[0].resolve();
    await pause();
    expect(reader.followed).toEqual([]);
  });

  it('gives up after the time limit', async () => {
    const { reader, gates, entries } = await waiting(30);
    reader.outline.goTo(entries[0]);
    await pause(100);
    gates[0].resolve();
    await pause();
    expect(reader.followed).toEqual([]);
    expect(reader.warned).toContainEqual(expect.stringContaining('went nowhere'));
    expect(reader.ended).toBe(1);
  });

  it('does nothing for an entry that goes nowhere', async () => {
    const { reader, gates, entries } = await waiting();
    reader.outline.goTo(entries[2]);
    expect(reader.left).toBe(0);
    // Not known yet, and then nowhere.
    reader.outline.goTo(entries[3]);
    gates.forEach((gate) => gate.resolve());
    await until(() => expect(reader.outline.pageOf(entries[3])).toBeNull());
    reader.outline.goTo(entries[3]);
    expect(reader.left).toBe(1);
    expect(reader.followed).toEqual([]);
  });
});
