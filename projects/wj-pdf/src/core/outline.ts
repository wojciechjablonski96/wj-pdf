import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { LoaderConfig } from './config';
import { pageFinder, resolveDestination, type Target } from './destinations';
import { withoutSecrets } from './errors';
import { OutlineBudget } from './outline-budget';
import type { Place } from './place';
import { batch, computed, signal, untracked, type Signal } from './signals';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

/** `'idle'`: there is no document, or `load()` was not called. */
export type WjPdfOutlineStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** A line of the outline. The same object for as long as the document is open. */
export interface WjPdfOutlineEntry {
  /** On one line, and never longer than 500 characters. It may be empty. */
  readonly title: string;
  readonly bold: boolean;
  readonly italic: boolean;
  /** An address outside the document, already checked, or `null`. Open it in a new tab, with `noopener`. */
  readonly url: string | null;
  /** Whether the file asks to show its children from the start. */
  readonly open: boolean;
  readonly children: readonly WjPdfOutlineEntry[];
}

/** The table of contents that the document has in it. */
export interface WjPdfDocumentOutline {
  readonly status: Signal<WjPdfOutlineStatus>;
  /** Those of the first level. Empty until it is `'ready'`, and when the document has no outline. */
  readonly entries: Signal<readonly WjPdfOutlineEntry[]>;
  /** The entry of the current page. `null` when there is none, or it is not known yet. */
  readonly current: Signal<WjPdfOutlineEntry | null>;
  /** Reads the outline of this document, and of those that come after it. After a failure, tries again. */
  load(): void;
  /** The page of an entry, from 1. `null` when it goes to none, `undefined` when it is not known yet. */
  pageOf(entry: WjPdfOutlineEntry): number | null | undefined;
  /** Goes to the place of an entry in the document, if it has one. */
  goTo(entry: WjPdfOutlineEntry): void;
}

export interface OutlineOptions {
  readonly document: Signal<PDFDocumentProxy | null>;
  readonly place: Pick<Place, 'mark' | 'page'>;
  /**
   * The reader is going to an entry: what else is on its way must be forgotten. Returns what says that
   * they go nowhere.
   */
  readonly leave: () => () => void;
  /** Brings the reader to a target, and then calls `arrived`. */
  readonly follow: (document: PDFDocumentProxy, target: Target, arrived: () => void) => void;
  readonly warn: LoaderConfig['warn'];
  /** In milliseconds, for the pages and for a `goTo`. */
  readonly timeLimit?: number;
}

/** What is used of an entry of pdf.js, whose types do not say all of it. Nobody has checked it. */
interface Item {
  readonly title?: unknown;
  readonly bold?: unknown;
  readonly italic?: unknown;
  readonly count?: unknown;
  readonly dest?: unknown;
  /** pdf.js refuses some addresses. The one that the file wrote, `unsafeUrl`, is never read. */
  readonly url?: unknown;
  readonly items?: unknown;
}

interface Asked {
  readonly document: PDFDocumentProxy | null;
  /** 0 when nobody wants the outline. */
  readonly attempt: number;
}

/** What was read, until now. */
interface Results {
  /** What they answer to. If it is no longer what is asked, they are old. */
  readonly asked: Asked;
  readonly status: WjPdfOutlineStatus;
  readonly entries: readonly WjPdfOutlineEntry[];
  /** Where the entries that may go somewhere go, as the file writes it. Parents before children. */
  readonly places: ReadonlyMap<WjPdfOutlineEntry, unknown>;
  /** `null` until they are all known, or the time is over. */
  readonly targets: Targets | null;
}

type Targets = ReadonlyMap<WjPdfOutlineEntry, Target | null>;

/** The entry that the reader followed, and the page where it brought them. */
interface Followed {
  readonly entry: WjPdfOutlineEntry;
  readonly page: number;
}

/** The entries after so many are left out: a file can have any number. */
export const MAX_ENTRIES = 20_000;
/** How many pages are asked for at a time. */
const AT_ONCE = 50;

const NO_ENTRIES: readonly WjPdfOutlineEntry[] = [];
const NO_PLACES: ReadonlyMap<WjPdfOutlineEntry, unknown> = new Map();

function isSameAsked(a: Asked, b: Asked): boolean {
  return a.document === b.document && a.attempt === b.attempt;
}

/**
 * The outline of one viewer. Its owner calls `update` when `asked` changes, `pageChanged` when the
 * current page does, and `forgetMove` when the reader goes somewhere else in another way than by
 * scrolling.
 */
export class Outline implements WjPdfDocumentOutline {
  private readonly attempt = signal(0);
  readonly asked: Signal<Asked> = computed(
    () => ({ document: this.options.document(), attempt: this.attempt() }),
    { equal: isSameAsked },
  );

  private readonly results = signal<Results | null>(null);
  /** Never those of an old document, also before `update` is called. */
  private readonly now: Signal<Results> = computed(() => {
    const [asked, results] = [this.asked(), this.results()];
    return results?.asked === asked ? results : resultsBefore(asked);
  });
  private readonly followed = signal<Followed | null>(null);

  readonly status: Signal<WjPdfOutlineStatus> = computed(() => this.now().status);
  readonly entries: Signal<readonly WjPdfOutlineEntry[]> = computed(() => this.now().entries);
  readonly current: Signal<WjPdfOutlineEntry | null> = computed(() => {
    const { places, targets } = this.now();
    const followed = this.followed();
    const page = this.options.place.page();
    if (followed && followed.page === page && places.has(followed.entry)) {
      return followed.entry;
    }
    return targets && entryOf(targets, places.keys(), page - 1);
  });

  /** What the results belong to, or will. */
  private inUse: Asked | null = null;
  /** The last `goTo`, while its page is not known. */
  private move: object | null = null;

  constructor(private readonly options: OutlineOptions) {}

  load(): void {
    untracked(() => {
      if (this.attempt() === 0 || this.status() === 'failed') {
        this.attempt.set(this.attempt() + 1);
      }
    });
  }

  pageOf(entry: WjPdfOutlineEntry): number | null | undefined {
    const { places, targets } = this.now();
    const target = places.has(entry) ? targets?.get(entry) : null;
    return target ? target.index + 1 : target;
  }

  goTo(entry: WjPdfOutlineEntry): void {
    untracked(() => {
      const { asked, places, targets } = this.now();
      const known = targets?.get(entry);
      if (!asked.document || !places.has(entry) || known === null) {
        return;
      }
      const end = this.options.leave();
      if (known) {
        this.follow(asked.document, entry, known);
      } else {
        void this.goLater(asked.document, entry, places.get(entry), end);
      }
    });
  }

  /** The reader goes somewhere else: a page that is known later must not bring them away. */
  forgetMove(): void {
    this.move = null;
  }

  /** The entry that was followed is the current one until then. */
  pageChanged(): void {
    untracked(() => {
      if (this.followed()?.page !== this.options.place.page()) {
        this.followed.set(null);
      }
    });
  }

  /** Reads what is asked. It may be called at any moment, and more than once. */
  update(): void {
    untracked(() => {
      const asked = this.asked();
      if (asked === this.inUse) {
        return;
      }
      this.inUse = asked;
      this.move = null;
      batch(() => {
        this.followed.set(null);
        this.results.set(null);
      });
      if (asked.document && asked.attempt > 0) {
        void this.read(asked, asked.document);
      }
    });
  }

  private isAsked(asked: Asked): boolean {
    // The document closes before `update` is called.
    return untracked(this.asked) === asked;
  }

  private async read(asked: Asked, document: PDFDocumentProxy): Promise<void> {
    const results = { ...resultsBefore(asked), status: 'ready' as const };
    try {
      // `null` without an outline, or when pdf.js cannot read it.
      const items: unknown = await document.getOutline();
      if (!this.isAsked(asked)) {
        return;
      }
      const { entries, places, warnings } = entriesIn(items);
      warnings.forEach((warning) => this.options.warn?.(warning));
      const titles = { ...results, entries, places };
      this.results.set(titles);
      const targets = await this.findPages(asked, document, places);
      if (this.isAsked(asked)) {
        this.results.set({ ...titles, targets });
      }
    } catch (cause) {
      if (this.isAsked(asked)) {
        this.options.warn?.(`The outline cannot be read: ${String(withoutSecrets(cause))}`);
        this.results.set({ ...results, status: 'failed' });
      }
    }
  }

  /** The targets of all the entries, or those known when the time is over. */
  private async findPages(
    asked: Asked,
    document: PDFDocumentProxy,
    places: Results['places'],
  ): Promise<Targets> {
    const targets = new Map<WjPdfOutlineEntry, Target | null>();
    const findPage = pageFinder(document);
    // One iterator for all: each takes the next one.
    const left = places.entries();
    let isOver = false;
    const find = async () => {
      for (const [entry, dest] of left) {
        const target = await resolveDestination(document, dest, findPage);
        if (isOver || !this.isAsked(asked)) {
          return;
        }
        targets.set(entry, target);
      }
    };
    const all = Promise.all(Array.from({ length: AT_ONCE }, find));
    if (await this.isLate(all)) {
      isOver = true;
      if (this.isAsked(asked)) {
        this.options.warn?.('The pages of the outline were not all found in time.');
      }
    }
    return targets;
  }

  private async goLater(
    document: PDFDocumentProxy,
    entry: WjPdfOutlineEntry,
    dest: unknown,
    end: () => void,
  ): Promise<void> {
    const move = {};
    this.move = move;
    const mark = this.options.place.mark();
    const search = resolveDestination(document, dest);
    const isLate = await this.isLate(search);
    const target = isLate ? null : await search;
    end();
    if (this.move !== move) {
      return;
    }
    this.move = null;
    if (isLate) {
      this.options.warn?.('The page of an entry was not found in time: its goTo went nowhere.');
    }
    // The reader may have scrolled somewhere else.
    if (target && this.options.place.mark() === mark) {
      this.follow(document, entry, target);
    }
  }

  private follow(document: PDFDocumentProxy, entry: WjPdfOutlineEntry, target: Target): void {
    this.options.follow(document, target, () =>
      this.followed.set({ entry, page: untracked(this.options.place.page) }),
    );
  }

  /** Waits for something, and says whether the time was over before it. */
  private async isLate(work: Promise<unknown>): Promise<boolean> {
    let stop: () => void = () => undefined;
    const late = new Promise<true>((resolve) => {
      stop = startTimeLimit(this.options.timeLimit ?? TIME_LIMIT, () => resolve(true));
    });
    try {
      return await Promise.race([work.then(() => false), late]);
    } finally {
      stop();
    }
  }
}

/** Before anything is read. */
function resultsBefore(asked: Asked): Results {
  const isLoading = asked.document && asked.attempt > 0;
  return {
    asked,
    status: isLoading ? 'loading' : 'idle',
    entries: NO_ENTRIES,
    places: NO_PLACES,
    targets: null,
  };
}

/** An entry that its children are still to be put in. */
interface Growing extends WjPdfOutlineEntry {
  readonly children: Growing[];
}

function entryFrom(
  { title, bold, italic, url, count, items }: Item,
  budget: OutlineBudget,
): Growing {
  return {
    title: budget.title(title),
    bold: bold === true,
    italic: italic === true,
    url: budget.address(url),
    open: Number(count) > 0 && Array.isArray(items) && items.length > 0,
    children: [],
  };
}

/**
 * The entries of the file, up to the limit. A level before the next one, so that what is left out is
 * the deepest. It does not call itself: a file can have any number of levels.
 */
function entriesIn(items: unknown) {
  const entries: Growing[] = [];
  const dests = new Map<WjPdfOutlineEntry, unknown>();
  const lists: [items: unknown, into: Growing[]][] = [[items, entries]];
  const budget = new OutlineBudget();
  let count = 0;
  let isCut = false;
  // It grows while it is read.
  for (const [siblings, into] of lists) {
    const all = Array.isArray(siblings) ? (siblings as readonly Item[]) : [];
    const kept = all.slice(0, MAX_ENTRIES - count);
    count += kept.length;
    isCut ||= kept.length < all.length;
    for (const item of kept) {
      const entry = entryFrom(item, budget);
      into.push(entry);
      if (entry.url === null && item.dest) {
        dests.set(entry, item.dest);
      }
      lists.push([item.items, entry.children]);
    }
  }
  const warnings = [
    isCut && `The outline has more than ${MAX_ENTRIES} entries: the others are not shown.`,
    budget.areTitlesLong && 'The titles of the outline are too long: some are cut.',
    budget.areAddressesLong && 'The addresses of the outline are too long: some are left out.',
  ].filter((warning) => warning !== false);
  return { entries, places: inOrder(entries, dests), warnings };
}

/** The same places, parents before children, as the reader sees them. */
function inOrder(entries: readonly Growing[], dests: Results['places']): Results['places'] {
  const places = new Map<WjPdfOutlineEntry, unknown>();
  // The next one is the last of the list.
  const left = [...entries].reverse();
  for (let entry = left.pop(); entry; entry = left.pop()) {
    if (dests.has(entry)) {
      places.set(entry, dests.get(entry));
    }
    for (let index = entry.children.length - 1; index >= 0; index--) {
      left.push(entry.children[index]);
    }
  }
  return places;
}

/** The entry of a page, from 0: the first one that begins on it, or the last one that began before. */
function entryOf(targets: Targets, entries: Iterable<WjPdfOutlineEntry>, page: number) {
  let found: WjPdfOutlineEntry | null = null;
  let start = -1;
  for (const entry of entries) {
    const index = targets.get(entry)?.index ?? Infinity;
    if (index <= page && (index > start || (index === start && index < page))) {
      found = entry;
      start = index;
    }
  }
  return found;
}
