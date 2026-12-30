import type { WjPdfSearch } from './search';
import { computed, signal, untracked, type Signal, type WritableSignal } from './signals';
import type { WjPdfTexts } from './texts';
import type { Watch } from './watch';

/** How long after the last letter the search begins, in milliseconds. */
export const TYPING = 250;

/** The switches of the bar, in order. */
export const SWITCHES = ['highlightAll', 'matchCase', 'matchAccents', 'wholeWord'] as const;
export type SearchSwitch = (typeof SWITCHES)[number];

type Format = (value: number) => string;

/**
 * The rules of the search bar, without a framework. While it is open, its field and the query of the
 * viewer are the same text. Closed, it keeps the text and leaves the query empty.
 */
export class SearchRules {
  private readonly draft = signal('');
  private readonly isTyping = signal(false);
  private readonly search = computed(() => this.viewer().search);
  /** The search that the bar writes in, or `null` while it is closed. */
  private inUse: WjPdfSearch | null = null;
  /** The last query that the bar wrote by itself. */
  private written = '';
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** What is in the field. */
  readonly text = this.draft.asReadonly();
  readonly canGo = computed(() => {
    const { status, hits } = this.search();
    return this.text() !== '' && (status() !== 'done' || hits().length > 0);
  });

  constructor(
    private readonly viewer: Signal<{ readonly search: WjPdfSearch }>,
    readonly isOpen: WritableSignal<boolean>,
  ) {}

  /** Follows the app, which can open the bar, close it and write the query. Returns what stops it. */
  attach(watch: Watch): () => void {
    const stops = [
      watch(
        // A new object each time: the app may close it in the same moment in which it opened.
        () => ({ search: this.isOpen() ? this.search() : null }),
        ({ search }) => this.use(search),
      ),
      watch(
        () => this.search().query(),
        (query) => this.hear(query),
      ),
    ];
    return () => {
      stops.forEach((stop) => stop());
      this.use(null);
    };
  }

  open(): void {
    this.isOpen.set(true);
    this.use(untracked(this.search));
  }

  close(): void {
    this.isOpen.set(false);
    this.use(null);
  }

  isOn(name: SearchSwitch): boolean {
    return this.search()[name]();
  }

  /** The reader wrote in the field. */
  type(text: string): void {
    this.draft.set(text);
    this.isTyping.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.send()) {
        this.inUse?.next();
      }
    }, TYPING);
  }

  /** Goes to another hit, of what is in the field now. */
  go(where: 'next' | 'previous'): void {
    this.send();
    this.inUse?.[where]();
  }

  toggle(name: SearchSwitch): void {
    const isOn = untracked(this.search)[name];
    isOn.set(!untracked(isOn));
    if (name !== 'highlightAll') {
      this.go('next');
    }
  }

  /** Such as "3 of 12". */
  result(texts: WjPdfTexts, format: Format): string {
    const { status, hits, current, missing } = this.search();
    const count = hits().length;
    if (status() === 'idle') {
      return '';
    }
    if (status() === 'searching' && count === 0) {
      return texts.searching;
    }
    const place = (current() ?? -1) + 1;
    const found = count > 0 ? texts.searchCount(format(place), format(count)) : texts.noResults;
    const left = status() === 'done' ? missing() : 0;
    return left > 0 ? `${found}, ${texts.searchMissing(format(left))}` : found;
  }

  /** What a screen reader says by itself: nothing, until the reader and the search have ended. */
  spoken(texts: WjPdfTexts, format: Format): string {
    const { status, hits, current } = this.search();
    if (this.isTyping() || status() !== 'done') {
      return '';
    }
    const place = current();
    const result = this.result(texts, format);
    return place === null ? result : `${result}, ${texts.searchPage(format(hits()[place].page))}`;
  }

  /** Puts the text of the field in the query. Returns whether it is another one. */
  private send(): boolean {
    this.stopTyping();
    const text = untracked(this.text);
    if (!this.inUse || untracked(this.inUse.query) === text) {
      return false;
    }
    this.write(text);
    return true;
  }

  private write(text: string): void {
    this.written = text;
    this.inUse?.query.set(text);
  }

  private stopTyping(): void {
    clearTimeout(this.timer);
    this.isTyping.set(false);
  }

  /** The query changed. What the bar wrote itself may be old: the reader may have gone on. */
  private hear(query: string): void {
    if (this.inUse && this.inUse === untracked(this.search) && query !== this.written) {
      this.stopTyping();
      this.written = query;
      this.draft.set(query);
    }
  }

  private use(search: WjPdfSearch | null): void {
    if (search === this.inUse) {
      return;
    }
    this.stopTyping();
    // The app may have written another one in the same moment.
    if (this.inUse && untracked(this.inUse.query) === this.written) {
      this.inUse.query.set('');
    }
    this.inUse = search;
    const given = search ? untracked(search.query) : '';
    if (given) {
      this.written = given;
      this.draft.set(given);
    } else {
      this.write(untracked(this.text));
    }
  }
}
