import type { Place } from './place';

/** How long the reader waits to be brought somewhere, in milliseconds. A choice, not a measure (D15). */
const PATIENCE = 1000;

/**
 * Brings the reader where a link or a search says, when what tells the exact place has arrived. One at
 * a time: the last one that was asked for.
 */
export class Follower {
  /** Forgets the one that waits. */
  private forgetWaiting: () => void = () => undefined;

  constructor(private readonly place: Place) {}

  /**
   * Calls `go` with what comes, or with `null` when it does not come: then the reader goes near, and
   * stays there. A second jump would be worse. Returns what forgets it.
   */
  follow<V>(coming: Promise<V>, go: (arrived: V | null) => void): () => void {
    this.forget();
    const before = this.place.mark();
    let isWaiting = true;
    const arrive = (arrived: V | null) => {
      if (!isWaiting) {
        return;
      }
      this.forget();
      // The reader may have scrolled somewhere else.
      if (this.place.mark() === before) {
        go(arrived);
      }
    };
    const timer = setTimeout(() => arrive(null), PATIENCE);
    const forget = () => {
      isWaiting = false;
      clearTimeout(timer);
    };
    this.forgetWaiting = forget;
    void coming.catch(() => null).then(arrive);
    return forget;
  }

  /** At any other change of place, and when the document closes. */
  forget(): void {
    this.forgetWaiting();
    this.forgetWaiting = () => undefined;
  }
}
