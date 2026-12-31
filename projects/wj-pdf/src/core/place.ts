import { documentHeight, GAP, pageAt, pageCount, pageHeight } from './layout';
import { computed, signal, untracked, type Signal } from './signals';

/** What is at the top edge of the window. */
export interface Anchor {
  /** From 0. */
  readonly index: number;
  /** How much of the page is above the edge, from 0 to 1. */
  readonly part: number;
  /** Pixels of the space above the page that are above the edge, from 0 to `GAP`. */
  readonly before: number;
}

const START: Anchor = { index: 0, part: 0, before: 0 };

/**
 * Two positions this close are the same. The browser rounds the scroll position, the height of the
 * content and that of the window, each on its own.
 */
const ROUNDING = 2;

function isSameAnchor(a: Anchor, b: Anchor): boolean {
  return a.index === b.index && a.part === b.part && a.before === b.before;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The place of the reader in the document (D4). The anchor is the only state: the page and the
 * scroll position are computed from it, so no zoom, resize or late page size can change the page.
 *
 * What the owner does:
 * - It calls `restore` after each render and each resize, before the browser can send a scroll event,
 *   and `scrolled` at each scroll event. The height of the window is up to date at both.
 * - It calls `restore` after each `goTo` too, also when no signal has changed: until then scroll
 *   events are ignored.
 * - It sets `overflow-anchor: none` on the scroller: a scroll position moved by the browser would be
 *   taken for a scroll of the reader.
 */
export class Place {
  private readonly anchor = signal(START, { equal: isSameAnchor });

  /** The layout that is in the DOM. After a zoom, `offsets` is ahead of it until the render. */
  private rendered: Float64Array = new Float64Array(1);

  /** Where the anchor was in the DOM when it was last read or restored. */
  private seenTop = 0;

  /** After `goTo`, or while the window is hidden: the scroll position says nothing of the reader. */
  private awaitingRestore = false;

  /** The current page, from 1. Before a document is there, the page that was asked for. */
  readonly page: Signal<number> = computed(() => {
    const count = pageCount(this.offsets());
    const page = this.anchor().index + 1;
    return count === 0 ? page : Math.min(page, count);
  });

  /** The scroll position of the anchor in the newest layout. */
  readonly top: Signal<number> = computed(() => this.topIn(this.offsets()));

  /**
   * The part of the height of the page for which `goTo` comes back here, from 0 to 1. It has no way to
   * say the space above a page: at another zoom, the place is that much away.
   */
  readonly position: Signal<number> = computed(() => {
    const offsets = this.offsets();
    const { index, part, before } = this.anchor();
    const last = pageCount(offsets) - 1;
    const space = last < 0 ? 0 : before / pageHeight(offsets, Math.min(index, last));
    // A page without height has no parts.
    return clamp(part + (space || 0), 0, 1);
  });

  /**
   * The page of the anchor, from 0. For who computes the layout: `page` and `top` read it. It is not
   * limited to the pages that there are.
   */
  readonly index: Signal<number> = computed(() => this.anchor().index);

  constructor(
    private readonly offsets: Signal<Float64Array>,
    private readonly windowHeight: Signal<number>,
  ) {}

  /** The window was scrolled, by the reader or by `restore`: only the reader moves the anchor. */
  scrolled(scrollTop: number): void {
    untracked(() => {
      this.followScroll(scrollTop, this.endOf(this.rendered));
    });
  }

  /**
   * Goes to a page, from 1, and to a part of its height, from 0 to 1. Any part has the space above
   * a page between it and the edge.
   */
  goTo(page: number, position = 0): void {
    const count = untracked(() => pageCount(this.offsets()));
    const index = Math.trunc(page) - 1 || 0;
    this.awaitingRestore = true;
    this.anchor.set({
      index: clamp(index, 0, count === 0 ? Infinity : count - 1),
      part: clamp(position || 0, 0, 1),
      before: 0,
    });
  }

  /**
   * Goes to a scroll position of the newest layout, as if the reader had scrolled there. When it is there
   * already, as with a document that is all in the window, the page stays.
   */
  scrollTo(top: number): void {
    untracked(() => {
      const offsets = this.offsets();
      const position = clamp(top, 0, this.endOf(offsets));
      if (Math.abs(position - this.top()) <= ROUNDING) {
        return;
      }
      this.awaitingRestore = true;
      this.anchor.set(this.anchorAt(position, offsets));
    });
  }

  /**
   * The newest layout is in the DOM. Returns the scroll position to set, which is the given one
   * when the place is already right. Moves the anchor when the reader has scrolled, with the event
   * still on its way.
   */
  restore(scrollTop: number): number {
    return untracked(() => {
      const newest = this.offsets();
      // The scroll was in the old layout. A position limited by a shorter content is not a scroll.
      this.followScroll(scrollTop, Math.min(this.endOf(this.rendered), this.endOf(newest)));
      this.rendered = newest;
      if (this.offsets() !== newest) {
        // The scroll went to a page that changes the layout, as with the page fit: a render follows.
        return scrollTop;
      }
      this.awaitingRestore = this.isHidden();
      const top = this.top();
      this.seenTop = top;
      return Math.abs(top - scrollTop) > ROUNDING ? top : scrollTop;
    });
  }

  /** Another value, by `===`, after each move of the reader or of `goTo`. No layout changes it. */
  mark(): Anchor {
    return untracked(this.anchor);
  }

  /** Whether nobody has moved since that mark. It changes with the place. */
  isUnmoved(mark: Anchor): boolean {
    return this.anchor() === mark;
  }

  /** Whether that mark and the place now are the same line of the newest layout. */
  isAt(mark: Anchor): boolean {
    return untracked(() => {
      const offsets = this.offsets();
      return Math.abs(this.topIn(offsets, mark) - this.topIn(offsets)) <= ROUNDING;
    });
  }

  /** Goes back to a mark. It is a move like the others: `mark` gives another value. */
  returnTo(mark: Anchor): void {
    this.awaitingRestore = true;
    this.anchor.set({ ...mark });
  }

  /** Whether the newest layout is in the DOM. If not, a render is on its way. */
  isRendered(): boolean {
    return untracked(() => this.rendered === this.offsets());
  }

  /** Moves the anchor when the reader has scrolled. `end` is the largest position possible. */
  private followScroll(scrollTop: number, end: number): void {
    // Safari goes past both ends, and comes back.
    const top = clamp(scrollTop, 0, end);
    const isSeen = Math.abs(top - Math.min(this.seenTop, end)) <= ROUNDING;
    if (isSeen || this.awaitingRestore || this.isHidden()) {
      return;
    }
    this.anchor.set(this.anchorAt(top, this.rendered));
    this.seenTop = top;
  }

  /** An element that is not displayed has no height, and its scroll position is 0. */
  private isHidden(): boolean {
    return this.windowHeight() <= 0;
  }

  private topIn(offsets: Float64Array, anchor: Anchor = this.anchor()): number {
    const count = pageCount(offsets);
    if (count === 0) {
      return 0;
    }
    const { index, part, before } = anchor;
    const page = Math.min(index, count - 1);
    const top = offsets[page] + before + part * pageHeight(offsets, page);
    return Math.min(top, this.endOf(offsets));
  }

  /** The largest scroll position. */
  private endOf(offsets: Float64Array): number {
    return Math.max(0, documentHeight(offsets) - this.windowHeight());
  }

  private anchorAt(top: number, offsets: Float64Array): Anchor {
    if (this.endOf(offsets) - top <= ROUNDING) {
      // At the end the page is the last one, also when it is shorter than the window.
      return { index: Math.max(0, pageCount(offsets) - 1), part: 1, before: GAP };
    }
    const index = pageAt(offsets, top);
    const above = top - offsets[index];
    const before = Math.min(above, GAP);
    return {
      index,
      part: clamp((above - before) / pageHeight(offsets, index), 0, 1),
      before,
    };
  }
}
