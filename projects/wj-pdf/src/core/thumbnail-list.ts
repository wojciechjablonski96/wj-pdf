import { labelOf } from './page-labels';
import { computed, signal, untracked, type Signal } from './signals';
import type { Watch } from './watch';

/** What the list uses of a viewer: only public members. */
export interface ListedViewer {
  readonly page: Signal<number>;
  readonly pageCount: Signal<number>;
  readonly pageLabels: Signal<readonly string[] | null>;
  pageSize(page: number): { readonly width: number; readonly height: number } | null;
  goTo(page: number): void;
}

/** The window of the list, in pixels. Without a size nobody sees it. */
export interface ListWindow {
  readonly width: number;
  readonly height: number;
}

/** What is used of the event of a key, and of a click. */
export type Modifiers = Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;
export type ListKey = Pick<KeyboardEvent, 'key'> & Modifiers;

/** The box of a row is never higher than this many times its width, nor lower than its inverse. */
const MAX_SHAPE = 2;
/** The rows that are there on each side of the window. */
const MARGIN = 1;

/**
 * The rules of the list of thumbnails, without a framework. All its rows have the same height, so a row
 * is found by arithmetic, and those that are not near the window do not exist. Pages are from 1.
 */
export class ThumbnailList {
  /** Where the list is scrolled to. */
  readonly top = signal(0);
  readonly window = signal<ListWindow>(
    { width: 0, height: 0 },
    { equal: (a, b) => a.width === b.width && a.height === b.height },
  );
  /** The height of a row, as it was measured. 0 until there is one to measure. */
  readonly rowHeight = signal(0);

  readonly count = computed(() => this.viewer().pageCount());
  readonly isSeen = computed(() => this.window().width > 0 && this.window().height > 0);
  /** Its rows have their places. */
  readonly isReady = computed(() => this.isSeen() && this.rowHeight() > 0);
  /** The height of all the rows. */
  readonly height = computed(() => this.count() * this.rowHeight());
  /** The height of the box of a row, when its width is 1. It is that of page 1. */
  readonly shape = computed(() => {
    const shape = this.shapeOf(1);
    return Math.min(Math.max(shape, 1 / MAX_SHAPE), MAX_SHAPE);
  });
  /** The page of the viewer. */
  readonly mark: Signal<number | null> = computed(() => this.inList(this.viewer().page()));
  /** The only row where `Tab` stops: the one in use, or the mark. */
  readonly stop: Signal<number | null> = computed(() => {
    const used = this.used();
    return used === null ? this.mark() : this.inList(used);
  });

  private readonly used = signal<number | null>(null);
  /** The row that has the focus stays until another one has it. */
  private readonly focused = signal<number | null>(null);

  private readonly first = computed(() => {
    const height = this.rowHeight();
    return height > 0 ? Math.max(1, Math.floor(this.top() / height) + 1 - MARGIN) : 1;
  });
  private readonly last = computed(() => {
    const height = this.rowHeight();
    const end = this.top() + this.window().height;
    // One is enough to be measured.
    return Math.min(this.count(), height > 0 ? Math.ceil(end / height) + MARGIN : 1);
  });

  /** The pages that have a row, in order. */
  readonly rows: Signal<readonly number[]> = computed(() => {
    const [first, last, stop, focused] = [this.first(), this.last(), this.stop(), this.focused()];
    if (!this.isSeen() || this.count() === 0) {
      return [];
    }
    const near = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
    const far = [stop, focused]
      .filter((page) => page !== null)
      .filter((page) => page <= this.count());
    return Array.from(new Set([...near, ...far])).sort((a, b) => a - b);
  });

  constructor(private readonly viewer: Signal<ListedViewer>) {}

  /** Forgets the row in use with another document, or another viewer. Returns what stops it. */
  attach(watch: Watch): () => void {
    let isFirst = true;
    return watch(
      () => (this.count() > 0 ? this.viewer() : null),
      () => {
        if (!isFirst) {
          this.used.set(null);
          this.focused.set(null);
        }
        isFirst = false;
      },
    );
  }

  /** A row has this height. The one at the top stays there, or the mark in the window if it was in it. */
  measure(height: number): void {
    const last = untracked(this.rowHeight);
    // A row that has left the DOM has none.
    if (height <= 0 || height === last) {
      return;
    }
    const [top, mark] = [untracked(this.top), untracked(this.mark)];
    const isMarkSeen = last > 0 && mark !== null && Math.abs(this.topToShow(mark) - top) <= 1;
    this.rowHeight.set(height);
    if (last > 0) {
      this.top.set((top * height) / last);
    }
    if (isMarkSeen) {
      this.top.set(this.topToShow(mark));
    }
  }

  /** The name of a page. `null` when it has none. */
  labelOf(page: number): string | null {
    return labelOf(this.viewer().pageLabels(), page);
  }

  /** Where the row of a page begins. */
  topOf(page: number): number {
    return (page - 1) * this.rowHeight();
  }

  /** It is in the window, or beside it: only these are drawn. */
  isNear(page: number): boolean {
    return page >= this.first() && page <= this.last();
  }

  /** The sides of a page, in percents of the box, which has the shape of page 1. */
  sidesOf(page: number): ListWindow {
    const ratio = this.shapeOf(page) / this.shape();
    return ratio > 1 ? { width: 100 / ratio, height: 100 } : { width: 100, height: 100 * ratio };
  }

  /** The focus is on this row. */
  focus(page: number): void {
    this.used.set(page);
    this.focused.set(page);
  }

  /** The reader presses a row. Returns whether that means something here. */
  choose(page: number, event: Modifiers): boolean {
    if (isModified(event)) {
      return false;
    }
    this.used.set(page);
    untracked(this.viewer).goTo(page);
    return true;
  }

  /** The reader presses a key on the row in use, which may be another one after it. */
  press(event: ListKey): boolean {
    const page = untracked(this.stop);
    if (page === null || isModified(event)) {
      return false;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      return this.choose(page, event);
    }
    const next = untracked(() => this.pageAfter(event.key, page));
    if (next === null) {
      return false;
    }
    this.used.set(Math.min(Math.max(next, 1), untracked(this.count)));
    return true;
  }

  private pageAfter(key: string, page: number): number | null {
    switch (key) {
      case 'ArrowDown':
        return page + 1;
      case 'ArrowUp':
        return page - 1;
      case 'PageDown':
        return page + this.rowsInWindow();
      case 'PageUp':
        return page - this.rowsInWindow();
      case 'Home':
        return 1;
      case 'End':
        return this.count();
      default:
        return null;
    }
  }

  /** Where the list is once it shows the whole row, or its top, and has moved as little as it can. */
  private topToShow(page: number): number {
    return untracked(() => {
      const start = this.topOf(page);
      return Math.min(start, Math.max(this.top(), start + this.rowHeight() - this.window().height));
    });
  }

  /** The whole ones. */
  private rowsInWindow(): number {
    const height = this.rowHeight();
    return height > 0 ? Math.max(1, Math.floor(this.window().height / height)) : 1;
  }

  /** The height of a page when its width is 1. */
  private shapeOf(page: number): number {
    const size = this.viewer().pageSize(page);
    return size && size.width > 0 && size.height > 0 ? size.height / size.width : 1;
  }

  private inList(page: number): number | null {
    const count = this.count();
    return count > 0 ? Math.min(Math.max(page, 1), count) : null;
  }
}

function isModified({ altKey, ctrlKey, metaKey, shiftKey }: Modifiers): boolean {
  return altKey || ctrlKey || metaKey || shiftKey;
}
