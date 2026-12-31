import { signal, type Signal } from './signals';

/** Whether the focus is in an element, or on it. Not while the reader is in another window. */
export class FocusWithin {
  private readonly isIn = signal(false);
  readonly focused: Signal<boolean> = this.isIn;

  /** Returns what stops it. */
  follow(element: HTMLElement): () => void {
    const stop = new AbortController();
    const { signal } = stop;
    element.addEventListener('focusin', () => this.isIn.set(true), { signal });
    element.addEventListener(
      'focusout',
      ({ relatedTarget }) =>
        this.isIn.set(relatedTarget instanceof Node && element.contains(relatedTarget)),
      { signal },
    );
    return () => {
      stop.abort();
      this.isIn.set(false);
    };
  }
}
