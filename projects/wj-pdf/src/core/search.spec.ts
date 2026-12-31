import type { PDFDocumentProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { FakeDocument } from '../../testing/fake-document';
import { MAX_TEXT } from './page-text';
import { MAX_DOCUMENT } from './document-text';
import { MAX_HITS, Search, type WjPdfHit } from './search';
import type { Anchor } from './place';
import { MAX_QUERY } from './search-pattern';
import { computed, signal } from './signals';

/** Another object at each move, as in `Place`. */
const newMark = (): Anchor => ({ index: 0, down: 0, across: 0, above: 0, beside: 0 });

/** A search with its reader, who goes where they are brought. */
class Reader {
  readonly document = signal<PDFDocumentProxy | null>(null);
  readonly page = signal(1);
  readonly warned: string[] = [];
  /** Where the reader was brought: page and start. */
  readonly shown: [number, number][] = [];
  /** Whether each hit is shown at once. If not, the test calls `arrive`. */
  isQuick = true;
  arrive: () => void = () => undefined;
  /** Settles when the pages in the window are drawn. */
  drawn: Promise<void> = Promise.resolve();
  readonly search: Search;
  private place = newMark();
  /** How many moves were said to go nowhere, or to be over. */
  ended = 0;

  constructor(source: FakeDocument | null, timeLimit?: number) {
    this.document.set(source?.proxy ?? null);
    this.search = new Search({
      document: this.document,
      place: { mark: () => this.place, page: computed(() => this.page()) },
      leave: () => {
        this.search.forgetMove();
        return () => this.ended++;
      },
      show: (hit, shown) => {
        this.arrive = () => {
          this.shown.push([hit.page, hit.start]);
          this.scrollTo(hit.page);
          shown();
        };
        if (this.isQuick) {
          this.arrive();
        }
        return () => (this.arrive = () => undefined);
      },
      drawn: () => this.drawn,
      warn: (message) => this.warned.push(message),
      timeLimit,
    });
  }

  scrollTo(page: number): void {
    this.place = newMark();
    this.page.set(page);
  }

  ask(query: string): void {
    this.search.query.set(query);
    this.search.update();
  }

  async done(): Promise<void> {
    await vi.waitFor(() => expect(this.search.status()).toBe('done'), { interval: 5 });
  }
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
const placesOf = (hits: readonly WjPdfHit[]) =>
  hits.map(({ page, start, end }) => [page, start, end]);
const ANIMALS = ['a cat and a dog', 'nothing', 'a dog, a Cat', 'a cât'];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Search', () => {
  it('does nothing until there is a query', () => {
    const source = new FakeDocument(ANIMALS);
    const { search } = new Reader(source);
    search.update();
    search.next();
    expect(search.status()).toBe('idle');
    expect(search.hits()).toEqual([]);
    expect(search.current()).toBeNull();
    expect(search.missing()).toBe(0);
    expect(source.asked).toEqual([]);
  });

  it('finds every hit, in the order of the document, and does not move the reader', async () => {
    const reader = new Reader(new FakeDocument(ANIMALS));
    reader.ask('cat');
    expect(reader.search.status()).toBe('searching');
    await reader.done();
    expect(placesOf(reader.search.hits())).toEqual([
      [1, 2, 5],
      [3, 9, 12],
      [4, 2, 5],
    ]);
    expect(reader.search.current()).toBeNull();
    expect(reader.shown).toEqual([]);
  });

  it('answers at once when the switches change, without reading again', async () => {
    const source = new FakeDocument([...ANIMALS, 'cats']);
    const reader = new Reader(source);
    const { search } = reader;
    reader.ask('cat');
    await reader.done();
    const pages = () => search.hits().map(({ page }) => page);
    expect(pages()).toEqual([1, 3, 4, 5]);
    search.matchCase.set(true);
    // Those of the old switches are never seen, also before the engine hears.
    expect(pages()).toEqual([]);
    expect(search.status()).toBe('searching');
    search.update();
    expect(search.status()).toBe('done');
    expect(pages()).toEqual([1, 4, 5]);
    search.matchAccents.set(true);
    search.update();
    expect(pages()).toEqual([1, 5]);
    search.wholeWord.set(true);
    search.update();
    expect(pages()).toEqual([1]);
    expect(source.asked).toHaveLength(5);
  });

  it('counts a letter written as two only once', async () => {
    const reader = new Reader(new FakeDocument(['o\ufb00er']));
    reader.ask('f');
    await reader.done();
    expect(placesOf(reader.search.hits())).toEqual([[1, 1, 2]]);
  });
});

describe('Search, from hit to hit', () => {
  it('goes from one to the next, and around', async () => {
    const reader = new Reader(new FakeDocument(ANIMALS));
    const { search } = reader;
    reader.ask('cat');
    await reader.done();
    const currents = [1, 1, 1, 1, -1, -1].map((step) => {
      if (step > 0) {
        search.next();
      } else {
        search.previous();
      }
      return search.current();
    });
    expect(currents).toEqual([0, 1, 2, 0, 2, 1]);
    expect(reader.shown.map(([page]) => page)).toEqual([1, 3, 4, 1, 4, 3]);
  });

  it('goes on in the same page', async () => {
    const reader = new Reader(new FakeDocument(['x x x']));
    reader.ask('x');
    await reader.done();
    reader.search.previous();
    expect(reader.search.current()).toBe(2);
    reader.search.previous();
    expect(reader.search.current()).toBe(1);
    reader.search.next();
    reader.search.next();
    expect(reader.search.current()).toBe(0);
  });

  it('stays on the only hit', async () => {
    const reader = new Reader(new FakeDocument(['', 'x', '']));
    reader.ask('x');
    await reader.done();
    reader.search.next();
    reader.search.next();
    reader.search.previous();
    expect(reader.search.current()).toBe(0);
    expect(reader.shown).toEqual([
      [2, 0],
      [2, 0],
      [2, 0],
    ]);
  });

  it.each([
    ['next', 3],
    ['previous', 1],
  ] as const)('begins from the page of the reader: %s()', async (move, page) => {
    const reader = new Reader(new FakeDocument(['x', '', 'x', 'x']));
    reader.scrollTo(2);
    reader.ask('x');
    await reader.done();
    reader.search[move]();
    expect(reader.shown).toEqual([[page, 0]]);
  });

  it('begins a longer query where the shorter one was', async () => {
    const reader = new Reader(new FakeDocument(['ca cat car ca card']));
    reader.ask('ca');
    await reader.done();
    reader.search.next();
    reader.search.next();
    reader.search.next();
    reader.ask('car');
    expect(reader.search.current()).toBeNull();
    reader.search.next();
    expect(reader.shown.at(-1)).toEqual([1, 7]);
  });

  it('begins from the page when the reader has moved since', async () => {
    const reader = new Reader(new FakeDocument(['x x', 'x']));
    reader.ask('x');
    await reader.done();
    reader.search.next();
    reader.search.next();
    reader.scrollTo(2);
    reader.ask('X');
    reader.search.next();
    expect(reader.shown.at(-1)).toEqual([2, 0]);
  });

  it('reads first the pages of the reader', async () => {
    const source = new FakeDocument(['', '', '', '', '']);
    const reader = new Reader(source);
    reader.scrollTo(4);
    reader.ask('x');
    await reader.done();
    expect(source.asked).toEqual([3, 4, 0, 1, 2]);
  });

  it('goes to the first hit as soon as it is read', async () => {
    const source = new FakeDocument(['', 'x', 'x', 'x']);
    source.held.add(1).add(3);
    const reader = new Reader(source);
    reader.ask('x');
    reader.search.next();
    await vi.waitFor(() => expect(source.asked).toEqual([0, 1]));
    expect(reader.shown).toEqual([]);
    source.release(1);
    await vi.waitFor(() => expect(reader.shown).toEqual([[2, 0]]));
    expect(reader.search.status()).toBe('searching');
    expect(reader.search.current()).toBe(0);
    source.release(3);
    await reader.done();
  });

  it('counts the current one again when pages before it arrive', async () => {
    const source = new FakeDocument(['x x', 'x']);
    source.held.add(0);
    const reader = new Reader(source);
    reader.scrollTo(2);
    reader.ask('x');
    reader.search.next();
    await vi.waitFor(() => expect(reader.search.current()).toBe(0));
    source.release(0);
    await reader.done();
    expect(reader.search.current()).toBe(2);
  });

  it('does not bring back a reader who has gone somewhere else', async () => {
    const source = new FakeDocument(['', 'x', '']);
    source.held.add(1);
    const reader = new Reader(source);
    reader.ask('x');
    reader.search.next();
    await vi.waitFor(() => expect(source.asked).toEqual([0, 1]));
    reader.scrollTo(3);
    source.release(1);
    await reader.done();
    expect(reader.shown).toEqual([]);
    expect(reader.search.current()).toBeNull();
  });

  it('forgets a move when its owner says so', async () => {
    const source = new FakeDocument(['', 'x']);
    source.held.add(1);
    const reader = new Reader(source);
    reader.ask('x');
    reader.search.next();
    reader.search.forgetMove();
    await vi.waitFor(() => expect(source.asked).toEqual([0, 1]));
    source.release(1);
    await reader.done();
    expect(reader.shown).toEqual([]);
  });

  it('keeps a second move that was asked while the first one was arriving', async () => {
    const source = new FakeDocument(['x', '', 'x']);
    source.held.add(1);
    const reader = new Reader(source);
    reader.isQuick = false;
    reader.ask('x');
    reader.search.next();
    await vi.waitFor(() => expect(reader.search.current()).toBe(0));
    // It forgets the first one, which never arrives.
    reader.search.next();
    source.release(1);
    await reader.done();
    expect(reader.search.current()).toBe(1);
  });

  it('gives up a move when nothing is found', async () => {
    const reader = new Reader(new FakeDocument(['', '']));
    reader.ask('x');
    reader.search.next();
    await reader.done();
    reader.search.previous();
    expect(reader.search.current()).toBeNull();
    expect(reader.shown).toEqual([]);
  });
});

describe('Search, while pages come or do not', () => {
  it('reads when the drawings are done, and at once for who goes to a hit', async () => {
    const source = new FakeDocument(ANIMALS);
    const reader = new Reader(source);
    const drawing = deferred<void>();
    reader.drawn = drawing.promise;
    reader.ask('dog');
    await pause();
    expect(source.asked).toEqual([]);
    expect(reader.search.status()).toBe('searching');
    drawing.resolve();
    await reader.done();
    expect(source.asked).toEqual([0, 1, 2, 3]);

    const other = new Reader(new FakeDocument(ANIMALS));
    other.drawn = deferred<void>().promise;
    other.search.query.set('dog');
    other.search.next();
    await vi.waitFor(() => expect(other.shown).toEqual([[1, 12]]));
  });

  it('searches the pages that are read while it waits for the drawings', async () => {
    const source = new FakeDocument(ANIMALS);
    source.held.add(2);
    const reader = new Reader(source);
    reader.ask('cat');
    await vi.waitFor(() => expect(source.asked).toHaveLength(3));
    reader.drawn = new Promise(() => undefined);
    source.release(2);
    await pause();
    // Each look at the clock is the end of a slice: one page at a time.
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    reader.ask('a');
    await vi.waitFor(() => expect(reader.search.hits().at(-1)?.page).toBe(3));
    await pause();
    // And still leaves the others for later.
    expect(source.asked).toHaveLength(3);
  });

  it('ends the last of two queries that come together, when everything is read', async () => {
    const reader = new Reader(new FakeDocument(ANIMALS));
    reader.ask('cat');
    await reader.done();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    reader.ask('');
    reader.ask('dog');
    await reader.done();
    expect(reader.search.hits().map(({ page }) => page)).toEqual([1, 3]);
  });

  it('closes while it waits for the drawings', async () => {
    const source = new FakeDocument(ANIMALS);
    const reader = new Reader(source);
    const drawing = deferred<void>();
    reader.drawn = drawing.promise;
    reader.ask('dog');
    reader.document.set(null);
    reader.search.update();
    drawing.resolve();
    await pause();
    expect(source.asked).toEqual([]);
    expect(reader.search.status()).toBe('idle');
  });

  it('goes on with the pages when one cannot be read', async () => {
    const source = new FakeDocument(['x', 'x', 'x']);
    source.broken.add(1);
    const reader = new Reader(source);
    reader.ask('x');
    await reader.done();
    expect(reader.search.hits().map(({ page }) => page)).toEqual([1, 3]);
    expect(reader.search.missing()).toBe(1);
    reader.ask('');
    expect(reader.search.missing()).toBe(0);
  });

  it('tells of a page that is not read whole', async () => {
    const reader = new Reader(new FakeDocument(['x' + ' '.repeat(MAX_TEXT) + 'x']));
    reader.ask('x');
    await reader.done();
    expect(reader.search.hits()).toHaveLength(1);
    expect(reader.search.missing()).toBe(1);
  });

  it('stops asking when a page never arrives, and tries again with the next query', async () => {
    const source = new FakeDocument(['x', 'x', 'x']);
    source.held.add(1);
    const reader = new Reader(source, 50);
    reader.ask('x');
    await reader.done();
    expect(source.asked).toEqual([0, 1]);
    expect(reader.search.missing()).toBe(2);
    expect(reader.search.hits()).toHaveLength(1);
    reader.search.next();
    reader.search.next();
    expect(reader.shown).toHaveLength(2);
    source.held.clear();
    reader.ask('X');
    expect(reader.search.status()).toBe('searching');
    await reader.done();
    expect(reader.search.missing()).toBe(0);
    expect(reader.search.hits()).toHaveLength(3);
  });

  it('searches another document from the start, and leaves the old one', async () => {
    const [first, second] = [new FakeDocument(['x', 'x', 'x']), new FakeDocument(['', 'x'])];
    first.held.add(1);
    const reader = new Reader(first);
    reader.ask('x');
    reader.search.next();
    await vi.waitFor(() => expect(first.asked).toEqual([0, 1]));
    reader.document.set(second.proxy);
    expect(reader.search.hits()).toEqual([]);
    expect(reader.search.current()).toBeNull();
    reader.search.update();
    first.release(1);
    await reader.done();
    expect(placesOf(reader.search.hits())).toEqual([[2, 0, 1]]);
    expect(first.asked).toEqual([0, 1]);
    reader.document.set(null);
    reader.search.update();
    expect(reader.search.status()).toBe('idle');
    expect(reader.search.query()).toBe('x');
  });

  it('stops reading when the query is empty, and goes on later', async () => {
    const source = new FakeDocument(['x', 'x', 'x']);
    source.held.add(1);
    const reader = new Reader(source);
    reader.ask('x');
    await vi.waitFor(() => expect(source.asked).toEqual([0, 1]));
    reader.ask('');
    expect(reader.search.status()).toBe('idle');
    source.release(1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(source.asked).toEqual([0, 1]);
    reader.ask('x');
    await reader.done();
    expect(source.asked).toEqual([0, 1, 2]);
    expect(reader.search.hits()).toHaveLength(3);
  });

  it('takes what is not a text', () => {
    const reader = new Reader(new FakeDocument(['x']));
    reader.ask(null as unknown as string);
    expect(reader.search.status()).toBe('idle');
  });

  it('gives what to mark', async () => {
    const reader = new Reader(new FakeDocument(['x', 'y', 'x']));
    reader.ask('x');
    await reader.done();
    reader.search.next();
    const { pages, current, isAll } = reader.search.marks();
    expect(pages.map((hits) => hits?.length)).toEqual([1, 0, 1]);
    expect(current).toBe(pages[0]![0]);
    expect(isAll).toBe(true);
    reader.search.highlightAll.set(false);
    expect(reader.search.marks().isAll).toBe(false);
    expect(reader.search.hits()).toHaveLength(2);
  });
});

describe('Search, at its limits', () => {
  it('stops looking after very many hits, and tells of the pages that are left out', async () => {
    const page = 'a'.repeat(MAX_TEXT);
    const reader = new Reader(new FakeDocument(Array.from({ length: 7 }, () => page)));
    reader.ask('a');
    await reader.done();
    expect(reader.search.hits()).toHaveLength(MAX_HITS);
    expect(reader.search.missing()).toBe(7 - MAX_HITS / MAX_TEXT);
    // The next query begins from nothing.
    reader.ask('aa');
    await reader.done();
    expect(reader.search.missing()).toBe(0);
  });

  it('stops reading a document with too much text', async () => {
    const page = 'x'.repeat(MAX_TEXT);
    const room = MAX_DOCUMENT / MAX_TEXT;
    const source = new FakeDocument(Array.from({ length: room + 5 }, () => page));
    const reader = new Reader(source);
    reader.ask('a');
    await reader.done();
    expect(source.asked).toHaveLength(room);
    expect(reader.search.missing()).toBe(5);
    reader.search.next();
    reader.ask('b');
    await reader.done();
    expect(source.asked).toHaveLength(room);
  });

  it('counts a page whose text becomes too long', async () => {
    const reader = new Reader(new FakeDocument(['½'.repeat(MAX_TEXT)]));
    reader.ask('1/2');
    await reader.done();
    expect(reader.search.hits().at(-1)?.end).toBeLessThan(MAX_TEXT / 2);
    expect(reader.search.missing()).toBe(1);
  });

  it('goes on when the browser refuses an expression, without telling the query', async () => {
    const reader = new Reader(new FakeDocument(ANIMALS));
    reader.ask('cat');
    await reader.done();
    const { matchAll } = String.prototype;
    vi.spyOn(String.prototype, 'matchAll').mockImplementation(function (this: string, pattern) {
      if (pattern.flags.includes('v')) {
        throw new SyntaxError('dog');
      }
      return matchAll.call(this, pattern);
    });
    reader.ask('dog');
    expect(reader.search.status()).toBe('done');
    expect(reader.search.missing()).toBe(ANIMALS.length);
    expect(reader.warned[0]).toBe('Page 1 could not be searched.');
    vi.restoreAllMocks();
    reader.ask('dogs');
    reader.ask('dog');
    await reader.done();
    expect(reader.search.hits()).toHaveLength(2);
  });

  it('refuses a query that is too long, and says so once', () => {
    const reader = new Reader(new FakeDocument(['x']));
    reader.ask('x'.repeat(MAX_QUERY + 1));
    reader.search.update();
    reader.search.next();
    expect(reader.search.status()).toBe('done');
    expect(reader.search.hits()).toEqual([]);
    expect(reader.warned).toEqual([`The search takes at most ${MAX_QUERY} characters.`]);
  });
});
