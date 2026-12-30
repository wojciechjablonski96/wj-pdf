import type { PagePart } from './page-text';
import type { Place } from './place';

/** Where to go, and where the reader was when it was asked. */
interface Aim {
  readonly part: PagePart;
  readonly mark: unknown;
  readonly left: number;
}

/**
 * Brings a part of a page into the window from the left or from the right, when the page is wider than
 * the window. Up and down is of `Place`. Only a page in the DOM gives its width to the scroller, so it
 * waits for it, and forgets when the reader moves meanwhile.
 */
export class SideScroll {
  private aim: Aim | null = null;

  constructor(private readonly place: Place) {}

  /** After the place has changed. */
  ask(scroller: HTMLElement, part: PagePart): void {
    this.aim = { part, mark: this.place.mark(), left: scroller.scrollLeft };
  }

  forget(): void {
    this.aim = null;
  }

  /** `host` is that of the page, if it is in the DOM. */
  apply(scroller: HTMLElement, host: HTMLElement | undefined): void {
    const { aim } = this;
    if (!aim) {
      return;
    }
    const { scrollLeft, scrollWidth, clientWidth } = scroller;
    // A page that goes away can make the content narrower: that is not the reader.
    const isEnd = scrollWidth - clientWidth - scrollLeft < 1;
    const isMoved = scrollLeft !== aim.left && !isEnd;
    if (isMoved || this.place.mark() !== aim.mark) {
      this.forget();
    } else if (host && clientWidth > 0) {
      this.forget();
      const [left, right] = [aim.part.left, aim.part.right].map(
        (side) => host.offsetLeft + side * host.offsetWidth,
      );
      const isSeen = left >= scrollLeft && right <= scrollLeft + clientWidth;
      if (host.offsetWidth > clientWidth && !isSeen) {
        scroller.scrollTo({ left: (left + right - clientWidth) / 2, behavior: 'instant' });
      }
    }
  }
}
