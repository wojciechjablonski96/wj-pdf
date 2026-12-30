import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import type { Target } from './destinations';
import type { Place } from './place';

/** How long the reader waits for the page of a link, in milliseconds. A choice, not a measure (D15). */
const PATIENCE = 1000;

/** Follows the links inside a document, one at a time: the last one that was clicked. */
export class LinkFollower {
  /** Forgets the click that waits. */
  private forgetClick: () => void = () => undefined;

  /** `go` goes to a target. Its page is `null` when it does not come. */
  constructor(
    private readonly place: Place,
    private readonly go: (target: Target, page: PDFPageProxy | null) => void,
  ) {}

  /**
   * Goes to the target when its page has arrived, because only the page tells where the numbers of the
   * file are. If it does not come, goes to its start and stays there: a second jump would be worse.
   */
  follow(document: PDFDocumentProxy, target: Target): void {
    this.forget();
    const before = this.place.mark();
    let isWaiting = true;
    const arrive = (page: PDFPageProxy | null) => {
      if (!isWaiting) {
        return;
      }
      this.forget();
      // The reader may have scrolled somewhere else.
      if (this.place.mark() === before) {
        this.go(target, page);
      }
    };
    const timer = setTimeout(() => arrive(null), PATIENCE);
    this.forgetClick = () => {
      isWaiting = false;
      clearTimeout(timer);
    };
    void document
      .getPage(target.index + 1)
      .catch(() => null)
      .then(arrive);
  }

  /** At any other change of place, and when the document closes. */
  forget(): void {
    this.forgetClick();
    this.forgetClick = () => undefined;
  }
}
