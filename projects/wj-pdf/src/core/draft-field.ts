import { Composing } from './composing';

export type Field = HTMLInputElement | HTMLTextAreaElement;

interface Draft<Of> {
  /** What the reader writes: the name of this layer, the comment of this note. */
  readonly of: Of;
  readonly element: Field;
  /** What the app had, as the browser writes it in the field. */
  readonly given: string;
}

/**
 * The field that opens in a row of a panel. What the reader writes in it is theirs: the app may change
 * it, move its row or take it away in the meantime. One at a time.
 */
export class DraftField<Of extends object> {
  private draft: Draft<Of> | null = null;
  private isPressed = false;
  private readonly composing = new Composing();
  private readonly stop = new AbortController();

  constructor(
    private readonly panel: HTMLElement,
    /** With what the reader wrote, or `null` if there is nothing to keep. */
    private readonly ended: (of: Of, text: string | null) => void,
  ) {
    const { signal } = this.stop;
    panel.addEventListener('keydown', (event) => this.press(event), { signal });
    panel.addEventListener('focusout', () => this.leaveSoon(), { signal });
    panel.addEventListener('compositionstart', () => this.composing.start(), { signal });
    panel.addEventListener('compositionend', () => this.composing.end(), { signal });
    panel.addEventListener('mousedown', () => (this.isPressed = true), { signal });
    // Before the button that is clicked: it may lock the layer, and then nothing can be kept.
    panel.addEventListener('click', () => this.leave(), { capture: true, signal });
    for (const type of ['mouseup', 'dragend']) {
      window.addEventListener(type, () => this.release(), { signal });
    }
  }

  /** The field is in the DOM, or the app has something else to put in it. */
  show(element: Field, of: Of, value: string): void {
    const before = this.draft?.of === of ? this.draft : null;
    if (!before) {
      this.end(true);
    }
    const isWritten = !!before && before.element.value !== before.given;
    if (before?.element === element) {
      if (!isWritten) this.fill(element, of, value);
      return;
    }
    this.fill(element, of, value);
    if (isWritten) {
      const { value: text, selectionStart, selectionEnd } = before.element;
      element.value = text;
      element.setSelectionRange(selectionStart, selectionEnd);
    }
    element.focus();
    if (!before && element instanceof HTMLInputElement) element.select();
  }

  end(isKept: boolean): void {
    const { draft } = this;
    if (draft) {
      this.draft = null;
      const { value } = draft.element;
      this.ended(draft.of, isKept && value !== draft.given ? value : null);
    }
  }

  destroy(): void {
    this.stop.abort();
    this.end(true);
  }

  private fill(element: Field, of: Of, value: string): void {
    // Not when it is the same: it would move the caret.
    if (element.value !== value) element.value = value;
    this.draft = { of, element, given: element.value };
  }

  private press(event: KeyboardEvent): void {
    const element = this.draft?.element;
    // In languages that compose words, `Enter` also ends one.
    if (!element || event.target !== element || event.isComposing || this.composing.isOn()) {
      return;
    }
    const isName = element instanceof HTMLInputElement;
    if (event.key === 'Escape' || (event.key === 'Enter' && isName)) {
      // The key is for the field: it must not close a dialog of the app, or send its form, too.
      event.preventDefault();
      event.stopPropagation();
      this.end(!isName || event.key === 'Enter');
    }
  }

  /** Some browsers say it also of a row that is being moved: so a moment later. */
  private leaveSoon(): void {
    queueMicrotask(() => {
      // Without the field the rows below go up: not before the click on one of them.
      if (!this.isPressed) this.leave();
    });
  }

  /** The click, if there is one, comes just after. */
  private release(): void {
    if (this.isPressed) {
      setTimeout(() => {
        this.isPressed = false;
        this.leave();
      });
    }
  }

  /** Not when the reader only goes to another window. */
  private leave(): void {
    const { activeElement } = this.panel.getRootNode() as Document | ShadowRoot;
    if (this.draft && activeElement !== this.draft.element) this.end(true);
  }
}
