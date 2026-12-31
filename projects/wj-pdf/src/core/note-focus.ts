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

  constructor(
    /** Those of the pages near the reader, from 1. */
    private readonly views: ReadonlyMap<number, NotesView>,
    private readonly selected: () => string | null,
    private readonly scroller: () => HTMLElement | null,
  ) {}

  /** The note is the selected one. */
  give({ id, page }: WjPdfNote): void {
    this.wanted = { id, page, from: document.activeElement };
    this.check();
  }

  /** The reader goes somewhere else. */
  forget(): void {
    this.wanted = null;
  }

  /** The notes of a page are drawn. */
  check(): void {
    const { wanted } = this;
    const view = wanted && this.views.get(wanted.page);
    if (!view) {
      return;
    }
    if (this.isElsewhere(wanted) || this.selected() !== wanted.id) {
      this.wanted = null;
      return;
    }
    // Now: who watches the selected note may come later.
    view.showFrame();
    if (view.focus()) {
      this.wanted = null;
    }
  }

  /** The reader took the focus somewhere else in the meantime. */
  private isElsewhere({ from }: Wanted): boolean {
    const { activeElement, body } = document;
    const scroller = this.scroller();
    const root = scroller?.getRootNode() as Document | ShadowRoot | undefined;
    // What had it in the pages may have left the DOM with its page: then the scroller has it.
    const isInPages = !!root?.activeElement && scroller?.contains(root.activeElement);
    return !isInPages && !!activeElement && activeElement !== body && activeElement !== from;
  }
}
