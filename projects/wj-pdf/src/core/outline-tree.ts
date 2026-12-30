import { hostOf } from './addresses';
import type { WjPdfDocumentOutline, WjPdfOutlineEntry } from './outline';
import { computed, signal, untracked, type Signal, type WritableSignal } from './signals';
import type { WjPdfTexts } from './texts';
import type { Watch } from './watch';

/** A row that is shown. */
export interface OutlineRow {
  readonly entry: WjPdfOutlineEntry;
  readonly parent: OutlineRow | null;
  /** From 1, as all the numbers here: they are those of the ARIA attributes. */
  readonly level: number;
  /** Among its siblings. */
  readonly position: number;
  /** How many siblings, with itself. */
  readonly count: number;
  /** `null` without children. */
  readonly isOpen: boolean | null;
  /** Where its address goes, or `null` without one. */
  readonly host: string | null;
}

/** What is used of the event of a key. */
export type TreeKey = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>;

/** `'link'` asks to click the link of the row in use. `null`: the key is not of the tree. */
export type TreeAnswer = 'done' | 'link' | null;

/** With more rows than this, each is on one line, and the browser lays out only those that are seen. */
export const MANY_ROWS = 1000;
/** After this pause a letter begins another word, in milliseconds. */
export const TYPING_TIME = 500;

/** They come before a letter, and do not end the word. */
const PART_OF_A_LETTER: readonly string[] = ['Shift', 'CapsLock', 'AltGraph', 'Dead'];

type Entries = readonly WjPdfOutlineEntry[];
type OpenEntries = ReadonlySet<WjPdfOutlineEntry>;
type Parents = ReadonlyMap<WjPdfOutlineEntry, WjPdfOutlineEntry | null>;

/** The rules of the tree of the outline, without a framework. */
export class OutlineTree {
  private readonly entries = computed(() => this.outline().entries());
  private readonly parents = computed(() => parentsIn(this.entries()));
  /** Those that the file asks to open. None when the rows would be too many. */
  private readonly firstOpen = computed(() => {
    const open = new Set(Array.from(this.parents().keys()).filter((entry) => entry.open));
    return rowsOf(this.entries(), open).length > MANY_ROWS ? new Set<never>() : open;
  });
  private readonly open: Signal<OpenEntries> = computed(() => {
    const given = this.openEntries();
    // The app may keep those of a document that is no longer there.
    const isOurs = given && (given.size === 0 || Array.from(given).some((e) => this.has(e)));
    return isOurs ? given : this.firstOpen();
  });
  private readonly shown = computed(
    () => new Map(this.rows().map((row) => [row.entry, row] as const)),
  );
  private readonly used = signal<WjPdfOutlineEntry | null>(null);

  readonly rows: Signal<readonly OutlineRow[]> = computed(() =>
    rowsOf(this.entries(), this.open()),
  );
  readonly areMany: Signal<boolean> = computed(() => this.rows().length > MANY_ROWS);
  /** The row of the current entry, or of its nearest parent that is shown. */
  readonly mark: Signal<OutlineRow | null> = computed(() => this.nearest(this.outline().current()));
  /** The only row where `Tab` stops: the one in use, or the mark, or the first. */
  readonly stop: Signal<OutlineRow | null> = computed(
    () => this.nearest(this.used()) ?? this.mark() ?? this.rows().at(0) ?? null,
  );

  /** What was typed until now, and when the last letter was. */
  private typed = '';
  private typedAt = 0;

  constructor(
    private readonly outline: Signal<WjPdfDocumentOutline>,
    private readonly openEntries: WritableSignal<OpenEntries | null>,
  ) {}

  /** Puts back the choice of the file when the document is another one. Returns what stops it. */
  attach(watch: Watch): () => void {
    let last: Entries = [];
    return watch(
      () => this.entries(),
      (entries) => {
        // The first ones may come after what the app opens.
        if (last.length > 0) {
          this.openEntries.set(null);
        }
        last = entries;
      },
    );
  }

  /** The reader is on this row. */
  use(entry: WjPdfOutlineEntry): void {
    this.used.set(entry);
  }

  toggle(entry: WjPdfOutlineEntry): void {
    if (entry.children.length === 0) {
      return;
    }
    const open = new Set(untracked(this.open));
    if (!open.delete(entry)) {
      open.add(entry);
    }
    this.openEntries.set(open);
  }

  /** Goes to the place of the entry. One that goes nowhere opens and closes. */
  choose(entry: WjPdfOutlineEntry): TreeAnswer {
    if (entry.url !== null) {
      return 'link';
    }
    untracked(() => {
      const outline = this.outline();
      if (outline.pageOf(entry) === null) {
        this.toggle(entry);
      } else {
        outline.goTo(entry);
      }
    });
    return 'done';
  }

  /** The reader presses a key on the row in use, which may be another one after it. */
  press(event: TreeKey): TreeAnswer {
    const row = untracked(this.stop);
    const { key } = event;
    const isOurs = !event.altKey && !event.ctrlKey && !event.metaKey;
    if (!row || !isOurs || PART_OF_A_LETTER.includes(key)) {
      return null;
    }
    if (this.isLetter(key)) {
      this.type(key, row);
      return 'done';
    }
    this.typed = '';
    return key === 'Enter' || key === ' ' ? this.choose(row.entry) : this.move(key, row);
  }

  /** What is said instead of the rows. */
  line(texts: WjPdfTexts): string {
    switch (this.outline().status()) {
      case 'loading':
        return texts.loading;
      case 'failed':
        return texts.outlineFailed;
      case 'ready':
        return this.entries().length === 0 ? texts.noOutline : '';
      default:
        return '';
    }
  }

  private has(entry: WjPdfOutlineEntry): boolean {
    return this.parents().has(entry);
  }

  private nearest(entry: WjPdfOutlineEntry | null): OutlineRow | null {
    let shown = entry;
    while (shown && !this.shown().has(shown)) {
      shown = this.parents().get(shown) ?? null;
    }
    return (shown && this.shown().get(shown)) ?? null;
  }

  private move(key: string, row: OutlineRow): TreeAnswer {
    const rows = untracked(this.rows);
    const index = rows.indexOf(row);
    switch (key) {
      case 'ArrowDown':
        return this.goTo(rows[index + 1]);
      case 'ArrowUp':
        return this.goTo(rows[index - 1]);
      case 'Home':
        return this.goTo(rows[0]);
      case 'End':
        return this.goTo(rows.at(-1));
      case 'ArrowRight':
        return row.isOpen ? this.goTo(rows[index + 1]) : this.turn(row);
      case 'ArrowLeft':
        return row.isOpen ? this.turn(row) : this.goTo(row.parent);
      default:
        return null;
    }
  }

  private turn({ entry }: OutlineRow): TreeAnswer {
    // The row in use may have been only the first one, or the mark, which can move.
    this.use(entry);
    this.toggle(entry);
    return 'done';
  }

  /** The key is ours also where there is no other row: or the page of the app would scroll. */
  private goTo(row: OutlineRow | null | undefined): TreeAnswer {
    if (row) {
      this.use(row.entry);
    }
    return 'done';
  }

  /** A blank is one only in the middle of a word. The `*` opens a whole level in other trees. */
  private isLetter(key: string): boolean {
    const isTyping = this.typed !== '' && Date.now() - this.typedAt <= TYPING_TIME;
    if (!isTyping) {
      this.typed = '';
    }
    return Array.from(key).length === 1 && (isTyping || (key !== ' ' && key !== '*'));
  }

  private type(key: string, row: OutlineRow): void {
    const rows = untracked(this.rows);
    // The first letter looks for another row, and the next ones for a better one.
    const from = rows.indexOf(row) + (this.typed === '' ? 1 : 0);
    this.typed += key;
    this.typedAt = Date.now();
    const word = plain(this.typed);
    const begins = ({ entry }: OutlineRow) => plain(entry.title).startsWith(word);
    this.goTo(rows.slice(from).find(begins) ?? rows.slice(0, from).find(begins));
  }
}

/** Without accents and capitals. */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** All the entries, each with its parent. None of these calls itself: a file can be very deep. */
function parentsIn(entries: Entries): Parents {
  const parents = new Map<WjPdfOutlineEntry, WjPdfOutlineEntry | null>(
    entries.map((entry) => [entry, null]),
  );
  // It grows while it is read.
  for (const parent of parents.keys()) {
    parent.children.forEach((child) => parents.set(child, parent));
  }
  return parents;
}

/** The rows of the open branches, as they are read. */
function rowsOf(entries: Entries, open: OpenEntries): readonly OutlineRow[] {
  const rows: OutlineRow[] = [];
  // The next one is the last of the list.
  const left: OutlineRow[] = [];
  const add = (siblings: Entries, parent: OutlineRow | null) => {
    for (let index = siblings.length - 1; index >= 0; index--) {
      const entry = siblings[index];
      left.push({
        entry,
        parent,
        level: (parent?.level ?? 0) + 1,
        position: index + 1,
        count: siblings.length,
        isOpen: entry.children.length > 0 ? open.has(entry) : null,
        host: entry.url === null ? null : hostOf(entry.url),
      });
    }
  };
  add(entries, null);
  for (let row = left.pop(); row; row = left.pop()) {
    rows.push(row);
    if (row.isOpen) {
      add(row.entry.children, row);
    }
  }
  return rows;
}
