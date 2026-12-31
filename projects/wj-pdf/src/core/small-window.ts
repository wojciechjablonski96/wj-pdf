/**
 * A window over the page that does not stop the rest, a `popover="manual"`. It takes the focus when it
 * opens. When it closes, it gives the focus back only if it still has it: the reader may be elsewhere.
 */
export class SmallWindow {
  private before: Element | null = null;

  constructor(private readonly element: HTMLElement) {}

  /** `first` takes the focus. */
  open(first: HTMLElement): void {
    if (!this.isOpen) {
      this.before = this.focused;
      this.element.showPopover();
      first.focus({ preventScroll: true });
    }
  }

  close(): void {
    if (!this.isOpen) {
      return;
    }
    const { before } = this;
    const hasFocus = this.element.contains(this.focused);
    this.before = null;
    this.element.hidePopover();
    if (hasFocus && before instanceof HTMLElement) {
      before.focus({ preventScroll: true });
    }
  }

  private get focused(): Element | null {
    return (this.element.getRootNode() as Document | ShadowRoot).activeElement;
  }

  private get isOpen(): boolean {
    return this.element.matches(':popover-open');
  }
}
