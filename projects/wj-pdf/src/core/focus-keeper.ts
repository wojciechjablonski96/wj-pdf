/**
 * Gives the focus to the scroller when what had it leaves the DOM with its page. The browser gives it
 * to the `body`, where the keys scroll nothing (D15).
 */
export class FocusKeeper {
  /** What has the focus in a page. */
  private focused: Element | null = null;
  private readonly stop = new AbortController();
  /** The scroller has a `tabindex` of ours. */
  private isHelped = false;

  constructor(private readonly scroller: HTMLElement) {
    const { signal } = this.stop;
    scroller.addEventListener('focusin', ({ target }) => this.received(target), { signal });
    scroller.addEventListener('focusout', () => this.lost(), { signal });
  }

  /** Something may have left the DOM. */
  check(): void {
    if (!this.focused || this.focused.isConnected) {
      return;
    }
    this.focused = null;
    const { activeElement, body } = document;
    if (!activeElement || activeElement === body) {
      this.giveToScroller();
    }
  }

  destroy(): void {
    this.stop.abort();
    this.focused = null;
    this.endHelp();
  }

  /**
   * A `tabindex` lets it have the focus in any browser. Not for longer: without one, some browsers let
   * `Tab` stop on what scrolls when it has nothing else to stop on, as a document without links.
   */
  private giveToScroller(): void {
    if (!this.scroller.hasAttribute('tabindex')) {
      this.scroller.tabIndex = -1;
      this.isHelped = true;
    }
    this.scroller.focus({ preventScroll: true });
  }

  private endHelp(): void {
    if (this.isHelped) {
      this.isHelped = false;
      this.scroller.removeAttribute('tabindex');
    }
  }

  private received(target: EventTarget | null): void {
    this.focused = target instanceof Element && target !== this.scroller ? target : null;
  }

  /** Some browsers say it also of what is being removed, while it is still in the DOM: so a moment later. */
  private lost(): void {
    const { focused } = this;
    queueMicrotask(() => {
      // Not `:focus`, which matches nothing while the reader is in another window.
      const { activeElement } = this.scroller.getRootNode() as Document | ShadowRoot;
      // Still there, so the reader took the focus away.
      if (focused?.isConnected && this.focused === focused && activeElement !== focused) {
        this.focused = null;
      }
      if (activeElement !== this.scroller) {
        this.endHelp();
      }
    });
  }
}
