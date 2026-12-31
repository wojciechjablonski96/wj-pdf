import type { PageHosts } from './selected-pages';

/** On a page that is in the DOM to be ready, and that the reader does not see. */
export const BESIDE_CLASS = 'wj-pdf-beside';

/**
 * Gives the focus to the scroller when what had it leaves the DOM with its page or its row, or is hidden
 * with its page: the browser gives it to the `body`, where the keys scroll nothing (D15). And to the page where a link leads. It
 * never scrolls.
 */
export class FocusKeeper {
  /** What has the focus in a page. */
  private focused: Element | null = null;
  /** The page, from 0, that gets the focus as soon as it is in the DOM. */
  private expected: number | null = null;
  /**
   * What has a `tabindex` of ours. Only while it has the focus: a page with one from the start would
   * have the focus at each click on its text, and lose it when it leaves. Without one, some browsers
   * let `Tab` stop on what scrolls when it has nothing else to stop on.
   */
  private helped: HTMLElement | null = null;
  private readonly stop = new AbortController();

  constructor(
    private readonly scroller: HTMLElement,
    /** The pages, if links lead to them. */
    private readonly hosts: PageHosts = new Map(),
  ) {
    const { signal } = this.stop;
    scroller.addEventListener('focusin', ({ target }) => this.received(target), { signal });
    scroller.addEventListener('focusout', () => this.lost(), { signal });
  }

  /** Whether the focus is in a page, also when what had it has just left the DOM. */
  isInPage(): boolean {
    return !!this.focused;
  }

  /** The reader has followed a link in a page: the focus goes where they are now. */
  give(index: number): void {
    this.expected = index;
    this.deliver();
  }

  /** The reader goes somewhere else. */
  forget(): void {
    this.expected = null;
  }

  /** Gives it to the scroller itself. */
  take(): void {
    this.giveTo(this.scroller);
  }

  /** Something may have come in the DOM, or left it. */
  check(): void {
    this.deliver();
    const { focused } = this;
    if (focused && (!focused.isConnected || focused.closest(`.${BESIDE_CLASS}`))) {
      this.focused = null;
      // The browser takes it from what is hidden, but later.
      if (isNowhere() || this.active() === focused) {
        this.take();
      }
    }
  }

  destroy(): void {
    this.stop.abort();
    this.focused = null;
    this.expected = null;
    this.endHelp();
  }

  private deliver(): void {
    const host = [...this.hosts].find(([, index]) => index === this.expected)?.[0];
    // A page that is hidden cannot have it: it may be about to be shown.
    if (!host || host.classList.contains(BESIDE_CLASS)) {
      return;
    }
    this.expected = null;
    // The reader may be somewhere else by now.
    if (isNowhere() || this.scroller.contains(this.active())) {
      this.giveTo(host);
    }
  }

  private giveTo(element: HTMLElement): void {
    const before = this.helped;
    if (!element.hasAttribute('tabindex')) {
      element.tabIndex = -1;
      this.helped = element;
    }
    element.focus({ preventScroll: true });
    // Not before: it may have the focus until now.
    if (before !== this.helped) {
      before?.removeAttribute('tabindex');
    }
  }

  private endHelp(): void {
    this.helped?.removeAttribute('tabindex');
    this.helped = null;
  }

  /** Not `:focus`, which matches nothing while the reader is in another window. */
  private active(): Element | null {
    return (this.scroller.getRootNode() as Document | ShadowRoot).activeElement;
  }

  private received(target: EventTarget | null): void {
    this.focused = target instanceof Element && target !== this.scroller ? target : null;
  }

  /** Some browsers say it also of what is being removed, while it is still in the DOM: so a moment later. */
  private lost(): void {
    const { focused } = this;
    queueMicrotask(() => {
      const active = this.active();
      // Still there, so the reader took the focus away.
      if (focused?.isConnected && this.focused === focused && active !== focused) {
        this.focused = null;
        this.expected = null;
      }
      if (active !== this.helped) {
        this.endHelp();
      }
    });
  }
}

function isNowhere(): boolean {
  const { activeElement, body } = document;
  return !activeElement || activeElement === body;
}
