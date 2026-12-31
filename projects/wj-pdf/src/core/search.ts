import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { LoaderConfig } from './config';
import { DocumentText } from './document-text';
import type { FoldedText } from './folded-text';
import type { Place } from './place';
import { isTooLong, MAX_QUERY, searchPattern, type SearchSettings } from './search-pattern';
import { batch, computed, signal, untracked, type Signal, type WritableSignal } from './signals';

/** `'searching'`: not all pages are searched yet. */
export type WjPdfSearchStatus = 'idle' | 'searching' | 'done';

/** A place in the document where the query was found. */
export interface WjPdfHit {
  /** From 1. */
  readonly page: number;
  /** Characters of the text of the page as pdf.js reads it: another version may count differently. */
  readonly start: number;
  /** After the last one. */
  readonly end: number;
}

/** Looks for a text in the whole document. */
export interface WjPdfSearch {
  /** What to look for. It marks what it finds, and does not move the document: `next()` does. */
  readonly query: WritableSignal<string>;
  /** Whether `a` and `A` are different. `false` at the start. */
  readonly matchCase: WritableSignal<boolean>;
  /** Whether `e` and `é` are different. `false` at the start. */
  readonly matchAccents: WritableSignal<boolean>;
  /** Whether a hit inside a longer word does not count. `false` at the start. */
  readonly wholeWord: WritableSignal<boolean>;
  /** Marks every hit, and not only the current one. `true` at the start. */
  readonly highlightAll: WritableSignal<boolean>;
  /** In the order of the document. While the search goes on, those found until now. */
  readonly hits: Signal<readonly WjPdfHit[]>;
  /** The place in `hits` of the current one, from 0. `null` when there is none. */
  readonly current: Signal<number | null>;
  /** `'idle'` without a document or a query. A query that is too long is `'done'`, with no hits. */
  readonly status: Signal<WjPdfSearchStatus>;
  /** How many pages could not be searched, or not whole: they may have more hits. */
  readonly missing: Signal<number>;
  /** Goes to the next hit, or from the last one to the first. The first time, from the current page. */
  next(): void;
  /** Goes to the hit before, or from the first one to the last. */
  previous(): void;
}

export interface SearchOptions {
  readonly document: Signal<PDFDocumentProxy | null>;
  readonly place: Pick<Place, 'mark' | 'page'>;
  /**
   * A `next()` or a `previous()` begins: what else is on its way must be forgotten. Returns what says
   * that it goes nowhere.
   */
  readonly leave: () => () => void;
  /** Brings the reader to a hit, and then calls `shown`. Returns what stops it. */
  readonly show: (hit: WjPdfHit, shown: () => void) => () => void;
  /** Settles when the pages in the window are drawn. The reading waits for it, since pdf.js does both. */
  readonly drawn?: () => Promise<void>;
  readonly warn: LoaderConfig['warn'];
  /** In milliseconds, for each page. */
  readonly timeLimit?: number;
}

/** What to look for, and where. */
interface Asked extends SearchSettings {
  readonly document: PDFDocumentProxy | null;
}

/** The hits of each page, from 0. A page that is not searched yet has none. */
type PageHits = readonly (readonly WjPdfHit[] | undefined)[];

/** What to mark on the pages. */
export interface Marks {
  readonly pages: PageHits;
  readonly current: WjPdfHit | null;
  /** Whether to mark the others too. */
  readonly isAll: boolean;
}

interface Results {
  /** What they answer to. If it is no longer what is asked, they are old. */
  readonly asked: Asked;
  readonly pages: PageHits;
  readonly hits: readonly WjPdfHit[];
  readonly hit: WjPdfHit | null;
  readonly current: number | null;
  readonly status: WjPdfSearchStatus;
  readonly missing: number;
}

/** A `next()` or a `previous()` that looks for its hit. */
interface Move {
  readonly direction: 1 | -1;
  /** The place of the reader at the call. */
  readonly mark: unknown;
  /** The page to look at, from 0. Those before it have no hit to go to. */
  page: number;
  /** On that page, the first start that counts, or the last one going back. */
  bound: number;
  /** How many pages there are still to look at. The first one comes twice: the second time, whole. */
  left: number;
  /** Nobody waits for it any more. */
  readonly end: () => void;
}

/** How long the search works before the browser may do something else, in milliseconds. */
const SLICE = 10;
/** How often the results change while the pages arrive, in milliseconds. */
const PACE = 100;
/** The pages after so many hits are not searched, for the memory. A file can have the same letter forever. */
export const MAX_HITS = 1_000_000;

const NO_HITS: readonly WjPdfHit[] = [];

function isSameAsked(a: Asked, b: Asked): boolean {
  return (
    a.document === b.document &&
    a.query === b.query &&
    a.matchCase === b.matchCase &&
    a.matchAccents === b.matchAccents &&
    a.wholeWord === b.wholeWord
  );
}

function hitsIn({ text, startOf, endOf }: FoldedText, pattern: RegExp, page: number): WjPdfHit[] {
  const hits: WjPdfHit[] = [];
  let last = 0;
  for (const { 0: found, index } of text.matchAll(pattern)) {
    const start = startOf(index);
    const end = endOf(index + found.length);
    // Not twice in one letter: a ligature has two.
    if (start >= last) {
      hits.push({ page, start, end });
      last = end;
    }
  }
  return hits;
}

/** Time for the browser to do something else. */
function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

/**
 * The search of one viewer. It reads the document while there is a query, and finds what is asked in
 * the pages that are read. Its owner calls `update` when `asked` changes, and `forgetMove` when the
 * reader goes somewhere else in another way than by scrolling.
 */
export class Search implements WjPdfSearch {
  readonly query = signal('');
  readonly matchCase = signal(false);
  readonly matchAccents = signal(false);
  readonly wholeWord = signal(false);
  readonly highlightAll = signal(true);

  readonly asked: Signal<Asked> = computed(
    () => ({
      document: this.options.document(),
      // An app without types can give anything.
      query: String(this.query() ?? ''),
      matchCase: this.matchCase(),
      matchAccents: this.matchAccents(),
      wholeWord: this.wholeWord(),
    }),
    { equal: isSameAsked },
  );
  private readonly pattern = computed(() =>
    this.asked().document ? searchPattern(this.asked()) : null,
  );
  private readonly isTooLong = computed(() => {
    const { document, query } = this.asked();
    return !!document && isTooLong(query);
  });

  private readonly results = signal<Results | null>(null);
  /** Never those of an old query, also before `update` is called. */
  private readonly now: Signal<Results> = computed(() => {
    const [asked, results] = [this.asked(), this.results()];
    return results?.asked === asked
      ? results
      : {
          asked,
          pages: [],
          hits: NO_HITS,
          hit: null,
          current: null,
          status: this.statusBefore(),
          missing: 0,
        };
  });

  readonly hits: Signal<readonly WjPdfHit[]> = computed(() => this.now().hits);
  readonly current: Signal<number | null> = computed(() => this.now().current);
  readonly status: Signal<WjPdfSearchStatus> = computed(() => this.now().status);
  readonly missing: Signal<number> = computed(() => this.now().missing);
  readonly marks: Signal<Marks> = computed(() => {
    const { pages, hit } = this.now();
    return { pages, current: hit, isAll: this.highlightAll() };
  });

  /** What the fields below belong to. */
  private inUse: Asked | null = null;
  private text: DocumentText | null = null;
  /** The text that is being read. */
  private reading: DocumentText | null = null;
  private pages: (readonly WjPdfHit[] | undefined)[] = [];
  /** How many of the pages that are read are searched. */
  private searched = 0;
  /** How many hits `pages` has. */
  private found = 0;
  /** How many pages are left out, of those that are read whole. */
  private skipped = 0;
  /** Whether `pages` has more than the results. */
  private hasNews = false;
  private hit: WjPdfHit | null = null;
  /** The last hit where the reader was brought, and their place there. A new query begins at it. */
  private last: { readonly hit: WjPdfHit; mark: unknown } | null = null;
  private move: Move | null = null;
  /** Stops who is on the way to a hit. */
  private stay: () => void = () => undefined;
  /** Ends the wait for the drawings. */
  private wake: () => void = () => undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private published = 0;

  constructor(private readonly options: SearchOptions) {}

  next(): void {
    this.go(1);
  }

  previous(): void {
    this.go(-1);
  }

  /** The reader goes somewhere else: a hit that is found later must not bring them away. */
  forgetMove(): void {
    this.move?.end();
    this.move = null;
  }

  /** Puts in use what is asked. It may be called at any moment, and more than once. */
  update(): void {
    untracked(() => batch(() => this.begin(this.asked())));
  }

  private begin(asked: Asked): void {
    if (asked === this.inUse) {
      return;
    }
    if (asked.document !== (this.inUse?.document ?? null)) {
      this.text?.close();
      this.text = asked.document && new DocumentText(asked.document, this.options.timeLimit);
      this.last = null;
    }
    this.inUse = asked;
    this.pages = [];
    this.searched = 0;
    this.found = 0;
    this.skipped = 0;
    this.hasNews = true;
    this.hit = null;
    this.forgetMove();
    this.stay();
    this.text?.tryAgain();
    if (this.isTooLong()) {
      this.options.warn?.(`The search takes at most ${MAX_QUERY} characters.`);
    }
    this.look();
    this.publish();
    this.wake();
    void this.run();
  }

  private go(direction: 1 | -1): void {
    this.update();
    untracked(() =>
      batch(() => {
        const { text, hit, last } = this;
        if (!text || !this.pattern()) {
          return;
        }
        // First: it forgets the move of this search too.
        const end = this.options.leave();
        const mark = this.options.place.mark();
        const start = hit ?? (last && last.mark === mark ? last.hit : null);
        const whole = direction > 0 ? 0 : Infinity;
        this.move = {
          direction,
          mark,
          page: start ? start.page - 1 : this.currentPage(),
          // After the current hit. The last one of another query counts too.
          bound: start ? start.start + (hit ? direction : 0) : whole,
          left: text.document.numPages + 1,
          end,
        };
        this.follow();
        this.wake();
      }),
    );
  }

  /** Reads the pages, one at a time, and searches them, until there is nothing left to do. */
  private async run(): Promise<void> {
    const { text } = this;
    if (!text || this.reading === text) {
      return;
    }
    this.reading = text;
    // Begins with a pause: the pages of a document that has just come are not on their way yet.
    let isDone = false;
    let isDrawn = false;
    try {
      while (this.isOpen(text)) {
        const index = isDone ? this.nextToRead(text) : null;
        if (isDone && index === null) {
          this.finish();
          return;
        }
        if (index === null) {
          await pause();
        } else if (isDrawn || this.move) {
          // Who goes to a hit waits for it, and not for the drawings.
          isDrawn = false;
          await text.load(index);
        } else {
          isDrawn = await this.waitForDrawings();
        }
        if (this.isOpen(text)) {
          isDone = this.look();
          this.follow();
          this.publishSoon();
        }
      }
    } finally {
      // Another document may be in use.
      if (this.reading === text) {
        this.reading = null;
      }
    }
  }

  /** Returns `false` when there is something else to do before they end. */
  private waitForDrawings(): Promise<boolean> {
    return new Promise((resolve) => {
      this.wake = () => resolve(false);
      void Promise.resolve(this.options.drawn?.()).then(() => resolve(true));
    });
  }

  private isOpen(text: DocumentText): boolean {
    // The document closes before `update` is called.
    return this.text === text && untracked(this.options.document) === text.document;
  }

  private nextToRead(text: DocumentText): number | null {
    if (!untracked(this.pattern)) {
      return null;
    }
    const { move } = this;
    return move
      ? text.nextToRead(move.page, move.direction)
      : text.nextToRead(this.currentPage(), 1);
  }

  /** Searches the pages that are read, for a while. Returns whether it has searched all of them. */
  private look(): boolean {
    const { text } = this;
    const pattern = untracked(this.pattern);
    if (!text || !pattern) {
      return true;
    }
    const end = performance.now() + SLICE;
    while (this.searched < text.read.length) {
      const index = text.read[this.searched++];
      this.pages[index] = this.hitsOf(text, index, pattern);
      this.hasNews = true;
      if (performance.now() > end) {
        break;
      }
    }
    return this.searched === text.read.length;
  }

  private hitsOf(text: DocumentText, index: number, pattern: RegExp): readonly WjPdfHit[] {
    try {
      if (this.found < MAX_HITS) {
        const hits = hitsIn(text.textOf(index), pattern, index + 1);
        this.found += hits.length;
        return hits;
      }
    } catch {
      // The browser may refuse an expression. Its error has the query in it.
      this.options.warn?.(`Page ${index + 1} could not be searched.`);
    }
    this.skipped += text.isWhole(index) ? 1 : 0;
    return NO_HITS;
  }

  /** Goes on with a move, as far as the pages are searched. */
  private follow(): void {
    const { move, text } = this;
    if (!move || !text) {
      return;
    }
    if (this.options.place.mark() !== move.mark) {
      this.forgetMove();
      return;
    }
    for (; move.left > 0; move.left--) {
      const hits = this.pages[move.page];
      if (!hits && !this.isLost(text)) {
        return;
      }
      const hit = this.hitIn(hits ?? NO_HITS, move);
      if (hit) {
        this.show(hit);
        return;
      }
      const { numPages } = text.document;
      move.page = (move.page + move.direction + numPages) % numPages;
      move.bound = move.direction > 0 ? 0 : Infinity;
    }
    this.forgetMove();
  }

  /** A page that is not searched will never be. */
  private isLost(text: DocumentText): boolean {
    return text.isLost && this.searched === text.read.length;
  }

  private hitIn(hits: readonly WjPdfHit[], { direction, bound }: Move): WjPdfHit | null {
    if (direction > 0) {
      return hits.find(({ start }) => start >= bound) ?? null;
    }
    let index = hits.length - 1;
    while (index >= 0 && hits[index].start > bound) {
      index--;
    }
    return hits[index] ?? null;
  }

  private show(hit: WjPdfHit): void {
    const { place } = this.options;
    const last = { hit, mark: place.mark() };
    this.forgetMove();
    this.hit = hit;
    this.last = last;
    this.publish();
    this.stay = this.options.show(hit, () => {
      last.mark = place.mark();
    });
  }

  private currentPage(): number {
    return untracked(this.options.place.page) - 1;
  }

  private finish(): void {
    if (untracked(this.status) === 'searching') {
      this.publish();
    }
  }

  private publishSoon(): void {
    if (!this.hasNews) {
      return;
    }
    const wait = this.published + PACE - performance.now();
    if (wait <= 0) {
      this.publish();
    } else {
      this.timer ??= setTimeout(() => this.publish(), wait);
    }
  }

  /** Changes all the results together. */
  private publish(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.published = performance.now();
    const { inUse: asked, hit, pages } = this;
    if (!asked) {
      return;
    }
    const old = untracked(this.results);
    const isOld = this.hasNews || !old;
    this.hasNews = false;
    this.results.set({
      asked,
      pages: isOld ? pages.slice() : old.pages,
      hits: isOld ? pages.flatMap((hits) => hits ?? []) : old.hits,
      hit,
      current: hit && this.indexOf(hit),
      status: this.statusNow(),
      missing: untracked(this.pattern) ? (this.text?.missing ?? 0) + this.skipped : 0,
    });
  }

  private indexOf(hit: WjPdfHit): number {
    const before = this.pages.slice(0, hit.page - 1);
    const count = before.reduce((sum, hits) => sum + (hits?.length ?? 0), 0);
    return count + (this.pages[hit.page - 1]?.indexOf(hit) ?? 0);
  }

  private statusNow(): WjPdfSearchStatus {
    const { text } = this;
    const isDone = text && this.searched === text.read.length && text.nextToRead(0, 1) === null;
    return isDone && untracked(this.pattern) ? 'done' : untracked(() => this.statusBefore());
  }

  /** Before anything is read. */
  private statusBefore(): WjPdfSearchStatus {
    if (this.pattern()) {
      return 'searching';
    }
    return this.isTooLong() ? 'done' : 'idle';
  }
}
