import { signal, untracked, type Signal } from './signals';

/**
 * The page as the app and the viewer tell it to each other. The app gives it as a request, but also
 * gives back what the viewer announced, or never updates it: only a change made by the app is a
 * request. Pages are compared with `Object.is`, because the app can give `NaN`.
 */
export class PageExchange {
  /** The last page that the app gave. */
  private given: number | null = null;
  private readonly last = signal<number | null>(null);

  /** The last page told, by the app or by the viewer. It is `null` until the app gives one. */
  readonly known: Signal<number | null> = this.last;

  /** The app gives a page. Returns whether it is a request to go there. */
  received(page: number): boolean {
    if (Object.is(page, this.given)) {
      return false;
    }
    const isRequest = !Object.is(page, untracked(this.last));
    this.given = page;
    this.last.set(page);
    return isRequest;
  }

  /** The viewer told the app where the reader is. */
  announced(page: number): void {
    this.last.set(page);
  }

  /** The document was left: the app may now ask for the page where the reader was in it. */
  left(): void {
    this.last.set(this.given);
  }

  forget(): void {
    this.given = null;
    this.last.set(null);
  }
}
