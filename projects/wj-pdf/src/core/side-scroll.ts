import { bandOf, pageCount, type Layout } from './layout';
import type { PagePart } from './page-text';
import type { Place } from './place';

/** Where to go, and where the reader was when it was asked. */
type Aim = PageAim | BackAim;

/** To the side that the reader saw before. */
interface BackAim {
  /** The scroll position at a scale of 1. */
  readonly back: number;
  readonly mark: unknown;
  readonly left: number;
}

interface PageAim {
  readonly back?: undefined;
  /** The page, from 0. */
  readonly index: number;
  /** `null` for the start of the page. */
  readonly part: PagePart | null;
  readonly mark: unknown;
  readonly left: number;
}

/**
 * Brings a page, or a part of it, into the window from the left or from the right, when its band is wider
 * than the window. Up and down is of `Place`, and in a row the sides too. Only the pages in the DOM give
 * their width to the scroller, so it waits for them, and forgets when the reader moves meanwhile.
 */
export class SideScroll {
  private aim: Aim | null = null;
  /** The only band that was seen at the last aim, or `null` when they follow each other. */
  private shown: number | null = null;

  /** `hosts` are those of the pages in the DOM, each with its index. */
  constructor(
    private readonly place: Place,
    private readonly hosts: ReadonlyMap<HTMLElement, number>,
  ) {}

  /**
   * After the place has changed. The start of a page that is alone in its band moves nothing while the page
   * is in the middle of the window: who reads one page after the other at a large zoom keeps the column that
   * they were reading. Who turns the pages one band at a time begins each at its left edge. `left` is where
   * the scroller will be, when a render that is on its way moves it.
   */
  ask(
    scroller: HTMLElement,
    index: number,
    part: PagePart | null,
    left = scroller.scrollLeft,
  ): void {
    this.aim = { index, part, mark: this.place.mark(), left };
  }

  /**
   * Goes back to a scroll position, given at a scale of 1, as soon as the pages and the window are large
   * enough for it.
   */
  returnTo(scroller: HTMLElement, back: number): void {
    this.aim = { back, mark: this.place.mark(), left: scroller.scrollLeft };
  }

  forget(): void {
    this.aim = null;
  }

  /** Another zoom: what could not be reached before is not to be reached any more. */
  forgetReturn(): void {
    if (this.aim?.back !== undefined) {
      this.aim = null;
    }
  }

  apply(scroller: HTMLElement, layout: Layout): void {
    const { aim } = this;
    if (!aim) {
      return;
    }
    if (layout.isRow) {
      this.forget();
      return;
    }
    const { scrollLeft, scrollWidth, clientWidth } = scroller;
    // A page that goes away can make the content narrower: that is not the reader.
    const isEnd = scrollWidth - clientWidth - scrollLeft < 1;
    const isMoved = scrollLeft !== aim.left && !isEnd;
    if (isMoved || this.place.mark() !== aim.mark) {
      this.forget();
    } else if (aim.back !== undefined) {
      this.goBack(scroller, layout, aim);
    } else {
      this.goToPage(scroller, layout, aim);
    }
  }

  private goBack(scroller: HTMLElement, layout: Layout, aim: BackAim): void {
    const left = aim.back * layout.scale;
    scroller.scrollTo({ left, behavior: 'instant' });
    const { scrollLeft } = scroller;
    this.aim = Math.abs(scrollLeft - left) < 1 ? null : { ...aim, left: scrollLeft };
  }

  private goToPage(scroller: HTMLElement, layout: Layout, aim: PageAim): void {
    const host = [...this.hosts].find(([, index]) => index === aim.index)?.[0];
    if (!host || scroller.clientWidth === 0) {
      return;
    }
    const isTurned = layout.only !== null && layout.only !== this.shown;
    this.shown = layout.only;
    this.forget();
    const left = aim.part
      ? leftOf(scroller, host, aim.part)
      : startOf(scroller, host, layout, aim, isTurned);
    if (left !== null) {
      scroller.scrollTo({ left, behavior: 'instant' });
    }
  }
}

/** Where to scroll to have a part of a page in the middle, or `null` when it is seen already. */
function leftOf(scroller: HTMLElement, host: HTMLElement, part: PagePart): number | null {
  const { scrollLeft, clientWidth } = scroller;
  // What is out of the page is not in the window even when the page is.
  const [left, right] = [part.left, part.right].map(
    (side) => host.offsetLeft + Math.min(1, Math.max(0, side)) * host.offsetWidth,
  );
  const isSeen = left >= scrollLeft && right <= scrollLeft + clientWidth;
  return isSeen ? null : (left + right - clientWidth) / 2;
}

/** The left edge of a page, or `null` when the reader sees it already. */
function startOf(
  { scrollLeft, clientWidth }: HTMLElement,
  { offsetLeft, offsetWidth }: HTMLElement,
  layout: Layout,
  { index }: PageAim,
  isTurned: boolean,
): number | null {
  if (index >= pageCount(layout)) {
    return null;
  }
  const band = bandOf(layout, index);
  const keepsColumn = !isTurned && layout.firsts[band + 1] - layout.firsts[band] === 1;
  const [start, end] = [offsetLeft - scrollLeft, offsetLeft + offsetWidth - scrollLeft];
  const middle = clientWidth / 2;
  const isWhole = start >= 0 && end <= clientWidth;
  // Beside others, a page that begins farther to the right leaves the most of the window to the one before.
  const isSeen = start <= middle && (keepsColumn ? end >= middle : start >= 0);
  return isWhole || isSeen ? null : offsetLeft;
}
