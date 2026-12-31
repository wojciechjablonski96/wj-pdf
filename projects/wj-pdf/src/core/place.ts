import {
  bandAt,
  bandLength,
  bandOf,
  columnLayout,
  contentSize,
  documentLength,
  pageCount,
  pageHeight,
  pageLength,
  type Layout,
} from './layout';
import type { PagePart } from './page-text';
import { computed, signal, untracked, type Signal } from './signals';

/** Where a scroller is, in CSS pixels. */
export interface ScrollPosition {
  readonly top: number;
  readonly left: number;
}

/**
 * What is at the first edge of the window: the top one, or the left one when the pages are in a row. The
 * part of the other way is kept too, for a layout that goes that way.
 */
export interface Anchor {
  /** From 0. */
  readonly index: number;
  /**
   * How much of the page is above the window, where 1 is its whole height. It is more than 1 only when the
   * edge is under a page that is lower than another of its band.
   */
  readonly down: number;
  /** How much of the page is on the left of the window, where 1 is its whole width. Only a row reads it. */
  readonly across: number;
  /** Pixels of the space above the page that are out of the window, from 0 to the `gap` of the layout. */
  readonly above: number;
  /** Those of the space on the left of the page. Only a row reads it. */
  readonly beside: number;
}

const START: Anchor = { index: 0, down: 0, across: 0, above: 0, beside: 0 };
const ORIGIN: ScrollPosition = { top: 0, left: 0 };

/**
 * Two positions this close are the same. The browser rounds the scroll position, the height of the
 * content and that of the window, each on its own.
 */
const ROUNDING = 2;

function isSameAnchor(a: Anchor, b: Anchor): boolean {
  const isSamePart = a.down === b.down && a.across === b.across;
  return isSamePart && a.index === b.index && a.above === b.above && a.beside === b.beside;
}

function isClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= ROUNDING;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Safari goes past both ends, and comes back. */
function limited({ top, left }: ScrollPosition, end: ScrollPosition): ScrollPosition {
  return { top: clamp(top, 0, end.top), left: clamp(left, 0, end.left) };
}

/** The position along the way of the bands. */
function edgeOf({ isRow }: Layout, { top, left }: ScrollPosition): number {
  return isRow ? left : top;
}

/**
 * The place of the reader in the document (D4). The anchor is the only state: the page and the
 * scroll position are computed from it, so no zoom, resize or late page size can change the page.
 *
 * What the owner does:
 * - It calls `restore` after each render and each resize, before the browser can send a scroll event,
 *   and `scrolled` at each scroll event. The size of the window is up to date at both.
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
  private seen = ORIGIN;

  /** After `goTo`, or while the window is hidden: the scroll position says nothing of the reader. */
  private awaitingRestore = false;

  /** The current page, from 1. Before a document is there, the page that was asked for. */
  readonly page: Signal<number> = computed(() => {
    const count = pageCount(this.layout());
    const page = this.anchor().index + 1;
    return count === 0 ? page : Math.min(page, count);
  });

  /** The scroll position of the anchor in the newest layout, along the way of its bands. */
  readonly edge: Signal<number> = computed(() => this.edgeIn(this.layout()));

  /**
   * The part of the height of the page for which `goTo` comes back here, from 0 to 1. It has no way to
   * say the space above a page: at another zoom, the place is that much away. Nor has it one for what is
   * under a page that is lower than another of its band: there it is the end of the page.
   */
  readonly position: Signal<number> = computed(() => {
    const layout = this.layout();
    const { index, down, above } = this.anchor();
    const last = pageCount(layout) - 1;
    const space = last < 0 ? 0 : above / pageHeight(layout, Math.min(index, last));
    // A page without height has no parts.
    return clamp(down + (space || 0), 0, 1);
  });

  /**
   * The page of the anchor, from 0. For who computes the layout: `page` and `edge` read it. It is not
   * limited to the pages that there are.
   */
  readonly index: Signal<number> = computed(() => this.anchor().index);

  constructor(
    private readonly layout: Signal<Layout>,
    private readonly windowHeight: Signal<number>,
    private readonly windowWidth: Signal<number>,
  ) {}

  /** The window was scrolled, by the reader or by `restore`: only the reader moves the anchor. */
  scrolled(at: ScrollPosition): void {
    untracked(() => {
      this.followScroll(at, this.endOf(this.rendered));
    });
  }

  /**
   * Goes to a page, from 1, and to a part of its height, from 0 to 1. Any part has the space above
   * a page between it and the edge. In a row the left side of the page is at the edge.
   */
  goTo(page: number, position = 0): void {
    const count = untracked(() => pageCount(this.layout()));
    const index = Math.trunc(page) - 1 || 0;
    this.awaitingRestore = true;
    this.anchor.set({
      index: clamp(index, 0, count === 0 ? Infinity : count - 1),
      down: clamp(position || 0, 0, 1),
      across: 0,
      above: 0,
      beside: 0,
    });
  }

  /**
   * Goes to a position along the bands of the newest layout, as if the reader had scrolled there, for something in
   * a page, from 0: that is the current one when its band is the first in the window. When the position is
   * right already, as with a document that is all in the window, the band of the current page stays.
   */
  scrollTo(edge: number, index: number): void {
    untracked(() => {
      const layout = this.layout();
      const position = clamp(edge, 0, this.lastEdge(layout));
      if (!isClose(position, this.edge())) {
        this.awaitingRestore = true;
        this.anchor.set(this.anchorAt(position, layout, index));
        return;
      }
      const { index: now, down, above } = this.anchor();
      if (now !== index && bandOf(layout, now) === bandOf(layout, index)) {
        this.awaitingRestore = true;
        this.anchor.set(this.anchorIn(layout, index, above + down * pageHeight(layout, now)));
      }
    });
  }

  /**
   * Brings a part of a page, from 0, into the window of a row, and moves nothing when it is there already.
   * The page is then the current one: its left side is at the edge, unless the part is farther than the
   * window goes. `height` is that of the window, or its last one when it is hidden.
   */
  bring(index: number, part: PagePart, height: number): void {
    untracked(() => {
      const layout = this.layout();
      const width = this.windowWidth();
      const at = this.scrollIn(layout, this.seen);
      const reach = this.reachOf(layout, index);
      const top = Math.min(at.top, reach);
      const [from, to] = [part.top, part.bottom].map(
        (side) => layout.gap + clamp(side, 0, 1) * pageHeight(layout, index),
      );
      const start = layout.starts[index];
      const [left, right] = [part.left, part.right].map(
        (side) => start + layout.gap + clamp(side, 0, 1) * pageLength(layout, index),
      );
      const isInHeight = from >= top && to <= top + height;
      const isInWidth = (edge: number) => left >= edge && right <= edge + width;
      const isBeside = isInWidth(at.left);
      if (isInHeight && isBeside) {
        return;
      }
      const now = this.anchor();
      const edge = isInWidth(start) ? start : (left + right - width) / 2;
      const anchor =
        isBeside && now.index === index ? now : this.anchorIn(layout, index, edge - start);
      const line = isInHeight ? top : (from + to - height) / 2;
      this.awaitingRestore = true;
      this.anchor.set(this.atLine(layout, anchor, line));
    });
  }

  /**
   * The newest layout is in the DOM. Returns the scroll position to set, which is the given one
   * when the place is already right. Moves the anchor when the reader has scrolled, with the event
   * still on its way.
   */
  restore(at: ScrollPosition): ScrollPosition {
    return untracked(() => {
      const newest = this.layout();
      // The scroll was in the old layout. A position limited by a shorter content is not a scroll.
      this.followScroll(at, limited(this.endOf(this.rendered), this.endOf(newest)));
      const isTurned = this.rendered.isRow !== newest.isRow;
      this.rendered = newest;
      if (this.layout() !== newest) {
        // The scroll went to a page that changes the layout, as with the page fit: a render follows.
        return at;
      }
      this.awaitingRestore = this.isHidden();
      // What was scrolled along the bands says nothing when they go the other way.
      const to = this.scrollIn(newest, isTurned ? ORIGIN : at);
      this.seen = to;
      return {
        top: isClose(to.top, at.top) ? at.top : to.top,
        left: isClose(to.left, at.left) ? at.left : to.left,
      };
    });
  }

  /** Whether there is nothing more to scroll to, back for -1 or on for 1, in the newest layout. */
  isAtEdge(step: 1 | -1): boolean {
    return untracked(() => {
      const edge = this.edge();
      const rest = step < 0 ? edge : this.lastEdge(this.layout()) - edge;
      // Once for the browser, and once for a last step so small that the anchor has not followed it.
      return rest <= 2 * ROUNDING;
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
      const isSameLine = isClose(this.lineIn(layout, mark), this.lineIn(layout));
      return isSameLine && isClose(this.edgeIn(layout, mark), this.edgeIn(layout));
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
  private followScroll(position: ScrollPosition, end: ScrollPosition): void {
    const layout = this.rendered;
    const at = limited(position, end);
    const seen = limited(this.seen, end);
    const isDown = !isClose(at.top, seen.top);
    // Beside the pages of a band there is nothing to follow.
    const isAcross = layout.isRow && !isClose(at.left, seen.left);
    if (!(isDown || isAcross) || this.awaitingRestore || this.isHidden()) {
      return;
    }
    const old = this.anchor();
    const isAlong = layout.isRow ? isAcross : isDown;
    const anchor = isAlong ? this.anchorAt(edgeOf(layout, at), layout) : old;
    const isNewLine = layout.isRow && (isDown || anchor.index !== old.index);
    this.anchor.set(isNewLine ? this.atLine(layout, anchor, at.top) : anchor);
    // Not where nothing has moved: many small steps together are a scroll.
    this.seen = { top: isDown ? at.top : seen.top, left: isAcross ? at.left : seen.left };
  }

  /** An element that is not displayed has no size, and its scroll position is 0. */
  private isHidden(): boolean {
    return this.windowHeight() <= 0 || (this.layout().isRow && this.windowWidth() <= 0);
  }

  /** Where to scroll from `at`. The way across the bands stays as it is, unless the anchor is elsewhere. */
  private scrollIn(layout: Layout, at: ScrollPosition): ScrollPosition {
    const edge = this.edgeIn(layout);
    if (!layout.isRow) {
      return { top: edge, left: at.left };
    }
    const line = this.lineIn(layout);
    const isThere = isClose(Math.min(at.top, this.reachOf(layout, this.anchor().index)), line);
    return { top: isThere ? at.top : line, left: edge };
  }

  private edgeIn(layout: Layout, anchor: Anchor = this.anchor()): number {
    const { index, down, across, above, beside } = anchor;
    const count = pageCount(layout);
    if (count === 0) {
      return 0;
    }
    const page = Math.min(index, count - 1);
    const band = bandOf(layout, page);
    const [part, before] = layout.isRow ? [across, beside] : [down, above];
    // In another layout the page can be alone in its band, or beside a lower one.
    const seen = Math.min(part * pageLength(layout, page), bandLength(layout, band));
    return Math.min(layout.starts[band] + before + seen, this.lastEdge(layout));
  }

  /** How far down the anchor is in a row. In the other layouts `edgeIn` says it all. */
  private lineIn(layout: Layout, { index, down }: Anchor = this.anchor()): number {
    const reach = this.reachOf(layout, index);
    return reach && Math.min(down * pageHeight(layout, index), reach);
  }

  /**
   * How far down a page of a row goes, 0 when it is all in the window. One that is lower than another stops
   * there while the others go on.
   */
  private reachOf(layout: Layout, index: number): number {
    if (!layout.isRow || index >= pageCount(layout)) {
      return 0;
    }
    return Math.max(0, pageHeight(layout, index) + 2 * layout.gap - this.windowHeight());
  }

  /** An anchor at a line of a row. In a page that is all in the window it keeps its own. */
  private atLine(layout: Layout, anchor: Anchor, line: number): Anchor {
    const reach = this.reachOf(layout, anchor.index);
    const down = clamp(line, 0, reach) / pageHeight(layout, anchor.index);
    return reach > 0 ? { ...anchor, down, above: 0 } : anchor;
  }

  /** The largest scroll position. */
  private endOf(layout: Layout): ScrollPosition {
    const { width, height } = contentSize(layout);
    return {
      top: Math.max(0, height - this.windowHeight()),
      left: width === null ? 0 : Math.max(0, width - this.windowWidth()),
    };
  }

  /** The largest scroll position along the bands. */
  private lastEdge(layout: Layout): number {
    const length = layout.isRow ? this.windowWidth() : this.windowHeight();
    return Math.max(0, documentLength(layout) - length);
  }

  /**
   * The page is `wanted`, from 0, if it is in the band at that position. Who went to a page that is not
   * the first of its band stays there, until another band comes.
   */
  private anchorAt(edge: number, layout: Layout, wanted = this.anchor().index): Anchor {
    if (layout.only === null && this.lastEdge(layout) - edge <= ROUNDING) {
      // At the end the page is the last one, also when it is shorter than the window.
      const last = Math.max(0, pageCount(layout) - 1);
      return this.anchorIn(layout, last, Infinity);
    }
    const band = bandAt(layout, edge);
    const first = layout.firsts[band];
    const isHere = (index: number) => index >= first && index < layout.firsts[band + 1];
    const here = [wanted, this.anchor().index].find((index) => isHere(index)) ?? first;
    return this.anchorIn(layout, here, edge - layout.starts[band]);
  }

  /** The anchor in a page, with that many pixels of its band before the edge. */
  private anchorIn(layout: Layout, index: number, past: number): Anchor {
    const before = Math.min(past, layout.gap);
    const now = this.anchor();
    // What is of the other way is of the page that the reader has left.
    const { down, across, above, beside } = now.index === index ? now : START;
    const part = this.partIn(layout, index, past - before);
    return layout.isRow
      ? { index, down, above, across: part, beside: before }
      : { index, down: part, above: before, across, beside };
  }

  private partIn(layout: Layout, index: number, past: number): number {
    if (pageCount(layout) === 0) {
      return 1;
    }
    const length = pageLength(layout, index);
    // A page without length has no parts.
    return length > 0 ? Math.min(past, bandLength(layout, bandOf(layout, index))) / length : 0;
  }
}
