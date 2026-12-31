import type { WjPdfNote } from './note-types';
import type { NotesView } from './notes-view';

interface Wanted {
  readonly id: string;
  /** From 1. */
  readonly page: number;
  /** What had the focus when it was asked for. */
  readonly from: Element | null;
}

/** Gives the focus to a note as soon as it is on its page, which may be far and still to come. */
export class NoteFocus {
  private wanted: Wanted | null = null;
  private stop = new AbortController();

  constructor(
    /** Those of the pages near the reader, from 1. */
    private readonly views: ReadonlyMap<number, NotesView>,
    private readonly selected: () => string | null,
    private readonly scroller: () => HTMLElement | null,
  ) {}

  /** The note is the selected one. */
  give({ id, page }: WjPdfNote): void {
    this.forget();
    const scroller = this.scroller();
    this.wanted = { id, page, from: activeFrom(scroller) };
    this.check();
    if (this.wanted) {
      // With `capture`, the event in which the app asks is not taken for a later one.
      const listening = { capture: true, passive: true, signal: this.stop.signal };
      for (const type of ['keydown', 'pointerdown', 'wheel']) {
        scroller?.addEventListener(type, () => this.forget(), listening);
      }
    }
  }

  /** The reader goes somewhere else. */
  forget(): void {
    this.wanted = null;
    this.stop.abort();
    this.stop = new AbortController();
  }

  /** The notes of a page are drawn. */
  check(): void {
    const { wanted } = this;
    const view = wanted && this.views.get(wanted.page);
    if (!view) {
      return;
    }
    if (this.isElsewhere(wanted) || this.selected() !== wanted.id) {
      this.forget();
      return;
    }
    // Now: who watches the selected note may come later.
    view.showFrame();
    if (view.focus()) {
      this.forget();
    }
  }

  /** The reader took the focus somewhere else in the meantime. */
  private isElsewhere({ from }: Wanted): boolean {
    const scroller = this.scroller();
    const active = activeFrom(scroller);
    // What had it in the pages may have left the DOM with its page: then the scroller has it.
    const isInPages = !!active && !!scroller?.contains(active);
    return !isInPages && !!active && active !== document.body && active !== from;
  }
}

/** What has the focus, beside the pages: in a shadow root of the app the document only knows its host. */
function activeFrom(scroller: HTMLElement | null): Element | null {
  const root = scroller?.getRootNode() as Document | ShadowRoot | undefined;
  return root?.activeElement ?? document.activeElement;
}
