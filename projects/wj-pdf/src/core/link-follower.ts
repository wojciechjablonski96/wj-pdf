import type { PDFDocumentProxy } from 'pdfjs-dist';

import { positionIn, type Target } from './destinations';
import type { Place } from './place';

/** How long the reader waits for the page of a link, in milliseconds. A choice, not a measure (D15). */
const PATIENCE = 1000;

/** Follows the links inside a document, one at a time: the last one that was clicked. */
export class LinkFollower {
  /** Forgets the click that waits. */
  private forgetClick: () => void = () => undefined;

  /** `go` goes to a page, from 1, and to a part of its height, from 0 to 1. */
  constructor(
    private readonly place: Place,
    private readonly go: (page: number, position: number) => void,
  ) {}

  /**
   * Goes to the target when its page has arrived, because only the page tells where the numbers of the
   * file are. If it does not come, goes to its start and stays there: a second jump would be worse.
   */
  follow(document: PDFDocumentProxy, target: Target): void {
    this.forget();
    const before = this.place.mark();
    let isWaiting = true;
    const arrive = (position: number) => {
      if (!isWaiting) {
        return;
      }
      this.forget();
      // The reader may have scrolled somewhere else.
      if (this.place.mark() === before) {
        this.go(target.index + 1, position);
      }
    };
    const timer = setTimeout(() => arrive(0), PATIENCE);
    this.forgetClick = () => {
      isWaiting = false;
      clearTimeout(timer);
    };
    const position = async () => positionIn(await document.getPage(target.index + 1), target);
    void position()
      .catch(() => 0)
      .then(arrive);
  }

  /** At any other change of place, and when the document closes. */
  forget(): void {
    this.forgetClick();
    this.forgetClick = () => undefined;
  }
}
