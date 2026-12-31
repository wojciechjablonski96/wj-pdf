import {
  bandAt,
  bandHeight,
  bandOf,
  columnLayout,
  documentHeight,
  pageCount,
  pageHeight,
  type Layout,
} from './layout';
import { computed, signal, untracked, type Signal } from './signals';

/** What is at the top edge of the window. */
export interface Anchor {
  /** From 0. */
  readonly index: number;
  /**
   * How much of the page is above the edge, where 1 is its whole height. It is more than 1 only when the
   * edge is under a page that is lower than another of its band.
   */
  readonly part: number;
  /** Pixels of the space above the page that are above the edge, from 0 to the `gap` of the layout. */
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

  /** The layout that is in the DOM. After a zoom, `layout` is ahead of it until the render. */
  private rendered: Layout = columnLayout([], 1);

  /** Where the anchor was in the DOM when it was last read or restored. */
  private seenTop = 0;

  /** After `goTo`, or while the window is hidden: the scroll position says nothing of the reader. */
  private awaitingRestore = false;

  /** The current page, from 1. Before a document is there, the page that was asked for. */
  readonly page: Signal<number> = computed(() => {
    const count = pageCount(this.layout());
    const page = this.anchor().index + 1;
    return count === 0 ? page : Math.min(page, count);
  });

  /** The scroll position of the anchor in the newest layout. */
  readonly top: Signal<number> = computed(() => this.topIn(this.layout()));

  /**
   * The part of the height of the page for which `goTo` comes back here, from 0 to 1. It has no way to
   * say the space above a page: at another zoom, the place is that much away. Nor has it one for what is
   * under a page that is lower than another of its band: there it is the end of the page.
   */
  readonly position: Signal<number> = computed(() => {
    const layout = this.layout();
    const { index, part, before } = this.anchor();
    const last = pageCount(layout) - 1;
    const space = last < 0 ? 0 : before / pageHeight(layout, Math.min(index, last));
    // A page without height has no parts.
    return clamp(part + (space || 0), 0, 1);
  });

  /**
   * The page of the anchor, from 0. For who computes the layout: `page` and `top` read it. It is not
   * limited to the pages that there are.
   */
  readonly index: Signal<number> = computed(() => this.anchor().index);

  constructor(
    private readonly layout: Signal<Layout>,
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
    const count = untracked(() => pageCount(this.layout()));
    const index = Math.trunc(page) - 1 || 0;
    this.awaitingRestore = true;
    this.anchor.set({
      index: clamp(index, 0, count === 0 ? Infinity : count - 1),
      part: clamp(position || 0, 0, 1),
      before: 0,
    });
  }

  /**
   * Goes to a scroll position of the newest layout, as if the reader had scrolled there, for something in
   * a page, from 0: that is the current one when its band is the first in the window. When the position is
   * right already, as with a document that is all in the window, the band of the current page stays.
   */
  scrollTo(top: number, index: number): void {
    untracked(() => {
      const layout = this.layout();
      const position = clamp(top, 0, this.endOf(layout));
      if (Math.abs(position - this.top()) > ROUNDING) {
        this.awaitingRestore = true;
        this.anchor.set(this.anchorAt(position, layout, index));
        return;
      }
      const { index: now, part, before } = this.anchor();
      if (now !== index && bandOf(layout, now) === bandOf(layout, index)) {
        this.awaitingRestore = true;
        this.anchor.set(this.anchorIn(layout, index, before + part * pageHeight(layout, now)));
      }
    });
  }

  /**
   * The newest layout is in the DOM. Returns the scroll position to set, which is the given one
   * when the place is already right. Moves the anchor when the reader has scrolled, with the event
   * still on its way.
   */
  restore(scrollTop: number): number {
    return untracked(() => {
      const newest = this.layout();
      // The scroll was in the old layout. A position limited by a shorter content is not a scroll.
      this.followScroll(scrollTop, Math.min(this.endOf(this.rendered), this.endOf(newest)));
      this.rendered = newest;
      if (this.layout() !== newest) {
        // The scroll went to a page that changes the layout, as with the page fit: a render follows.
        return scrollTop;
      }
      this.awaitingRestore = this.isHidden();
      const top = this.top();
      this.seenTop = top;
      return Math.abs(top - scrollTop) > ROUNDING ? top : scrollTop;
    });
  }

  /** Whether there is nothing more to scroll to, up for -1 or down for 1, in the newest layout. */
  isAtEdge(step: 1 | -1): boolean {
    return untracked(() => {
      const top = this.top();
      const left = step < 0 ? top : this.endOf(this.layout()) - top;
      // Once for the browser, and once for a last step so small that the anchor has not followed it.
      return left <= 2 * ROUNDING;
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
      const layout = this.layout();
      const [there, here] = [mark, this.anchor()].map(({ index }) => bandOf(layout, index));
      if (layout.only !== null && there !== here) {
        return false;
      }
      return Math.abs(this.topIn(layout, mark) - this.topIn(layout)) <= ROUNDING;
    });
  }

  /** Goes back to a mark. It is a move like the others: `mark` gives another value. */
  returnTo(mark: Anchor): void {
    this.awaitingRestore = true;
    this.anchor.set({ ...mark });
  }

  /** Whether the newest layout is in the DOM. If not, a render is on its way. */
  isRendered(): boolean {
    return untracked(() => this.rendered === this.layout());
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

  private topIn(layout: Layout, anchor: Anchor = this.anchor()): number {
    const count = pageCount(layout);
    if (count === 0) {
      return 0;
    }
    const { index, part, before } = anchor;
    const page = Math.min(index, count - 1);
    const band = bandOf(layout, page);
    // In another layout the page can be alone in its band, or beside a lower one.
    const above = Math.min(part * pageHeight(layout, page), bandHeight(layout, band));
    return Math.min(layout.starts[band] + before + above, this.endOf(layout));
  }

  /** The largest scroll position. */
  private endOf(layout: Layout): number {
    return Math.max(0, documentHeight(layout) - this.windowHeight());
  }

  /**
   * The page is `wanted`, from 0, if it is in the band at that position. Who went to a page that is not
   * the first of its band stays there, until another band comes.
   */
  private anchorAt(top: number, layout: Layout, wanted = this.anchor().index): Anchor {
    if (layout.only === null && this.endOf(layout) - top <= ROUNDING) {
      // At the end the page is the last one, also when it is shorter than the window.
      const last = Math.max(0, pageCount(layout) - 1);
      return this.anchorIn(layout, last, Infinity);
    }
    const band = bandAt(layout, top);
    const first = layout.firsts[band];
    const isHere = (index: number) => index >= first && index < layout.firsts[band + 1];
    const here = [wanted, this.anchor().index].find((index) => isHere(index)) ?? first;
    return this.anchorIn(layout, here, top - layout.starts[band]);
  }

  /** The anchor in a page, with that many pixels of its band above the edge. */
  private anchorIn(layout: Layout, index: number, above: number): Anchor {
    const before = Math.min(above, layout.gap);
    if (pageCount(layout) === 0) {
      return { index, part: 1, before };
    }
    const seen = Math.min(above - before, bandHeight(layout, bandOf(layout, index)));
    const height = pageHeight(layout, index);
    // A page without height has no parts.
    return { index, part: height > 0 ? seen / height : 0, before };
  }
}
