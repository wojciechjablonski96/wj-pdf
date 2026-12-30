import { signal, type Signal } from './signals';

/** How long the zoom must stay still before the pages are drawn again. */
const SETTLE_MS = 150;

/**
 * The scale the pages are drawn for: the zoom, once it stops changing, by the pixel ratio of the
 * screen (D6). It is 0 until a zoom is known.
 */
export class DrawScale {
  private readonly current = signal(0);
  private readonly screen = signal(devicePixelRatio);
  private zoom = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private forgetScreen: () => void;

  readonly value: Signal<number> = this.current;
  /** The pixel ratio of the screen. */
  readonly ratio: Signal<number> = this.screen;

  constructor() {
    this.forgetScreen = this.watchScreen();
  }

  /** The first zoom counts at once, the next ones when they stop changing. */
  follow(zoom: number): void {
    this.zoom = zoom;
    clearTimeout(this.timer);
    if (this.current() === 0) {
      this.apply();
    } else {
      this.timer = setTimeout(() => this.apply(), SETTLE_MS);
    }
  }

  /** For a new document, whose first zoom counts at once. */
  reset(): void {
    clearTimeout(this.timer);
    this.zoom = 0;
    this.apply();
  }

  destroy(): void {
    clearTimeout(this.timer);
    this.forgetScreen();
  }

  private apply(): void {
    this.current.set(this.zoom * devicePixelRatio);
  }

  /** The window went to another screen, or the zoom of the browser changed. */
  private watchScreen(): () => void {
    const query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    const changed = () => {
      // The query is about one ratio: a new one is needed for the next change.
      this.forgetScreen = this.watchScreen();
      this.screen.set(devicePixelRatio);
      this.follow(this.zoom);
    };
    query.addEventListener('change', changed, { once: true });
    return () => query.removeEventListener('change', changed);
  }
}
