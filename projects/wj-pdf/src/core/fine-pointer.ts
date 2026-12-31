import { signal, type Signal } from './signals';

/** Whether something here points with precision, such as a mouse or a pen, and not only fingers. */
export class FinePointer {
  private readonly found = signal(false);
  readonly isThere: Signal<boolean> = this.found;

  /** Asks the browser, and follows it: a mouse can come later. Returns what stops it. */
  attach(): () => void {
    const query = matchMedia('(any-pointer: fine)');
    const follow = () => this.found.set(query.matches);
    follow();
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }
}
