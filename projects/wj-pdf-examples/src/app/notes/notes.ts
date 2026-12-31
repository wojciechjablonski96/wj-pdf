import { Component, computed, effect, signal, viewChild } from '@angular/core';
import {
  WjPdfNotesPanel,
  WjPdfToolbar,
  WjPdfViewer,
  type WjPdfSignature,
} from '@wojciechjablonski/pdf-viewer-angular';

import { keepNotes, readNotes } from './saved-notes';
import { readSignatures, saveSignatures } from './saved-signatures';

/** One for each document, so that each has its notes. */
const KEY = 'wj-pdf-example:notes of sample.pdf';
/** The first note goes this far from the corner of the page, and the next ones under it. In points. */
const MARGIN = 36;

/** `pageSize()` is in CSS pixels, 96 to an inch, and the places of the notes in points, 72 to an inch. */
const POINTS = 72 / 96;

/** Notes made with the toolbar, and with `viewer.notes`, and the panel that lists them. They are saved a moment after each change. */
@Component({
  selector: 'example-notes',
  imports: [WjPdfNotesPanel, WjPdfToolbar, WjPdfViewer],
  templateUrl: './notes.html',
  styleUrl: './notes.css',
})
export class Notes {
  private readonly viewer = viewChild.required(WjPdfViewer);
  private readonly refused = signal(false);
  /** One at a time: an older save that arrives last would write over a newer one. */
  private saving: Promise<void> = Promise.resolve();

  /** Those that the reader has kept, for each document. */
  protected readonly signatures = signal(readSignatures());
  /** What was saved is there: the reader can write, and nothing is lost when it arrives. */
  protected readonly ready = signal(false);
  protected readonly placing = signal(false);
  protected readonly told = computed(() => {
    const { incomplete, unsaved } = this.viewer().notes;
    if (!this.ready()) return 'The notes are coming';
    if (incomplete()) return 'Some notes cannot be read. Saving is off, so that they are not lost';
    if (this.refused()) return 'The notes cannot be saved';
    return unsaved() ? 'Not saved yet' : 'Saved';
  });

  constructor() {
    effect((onCleanup) => {
      const { incomplete, layers, notes, unsaved } = this.viewer().notes;
      notes();
      layers();
      if (!unsaved() || incomplete()) return;
      const timer = setTimeout(() => {
        this.saving = this.saving.then(() => this.save());
      }, 500);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected async load(): Promise<void> {
    const saved = await readNotes(KEY);
    if (saved !== null) this.viewer().notes.apply(saved);
    this.ready.set(true);
  }

  protected keepSignatures(signatures: readonly WjPdfSignature[]): void {
    this.signatures.set(signatures);
    saveSignatures(signatures);
  }

  protected addToPage(words: HTMLInputElement): void {
    const page = this.viewer().page();
    const size = this.viewer().pageSize(page);
    if (!size) return;
    const others = this.viewer()
      .notes.notes()
      .filter((note) => note.page === page);
    const y = size.height * POINTS - MARGIN * (others.length + 1);
    this.add(words, { page, x: MARGIN, y });
  }

  protected put(words: HTMLInputElement, event: MouseEvent): void {
    if (!this.placing()) return;
    const place = this.viewer().notes.placeAt(event.clientX, event.clientY);
    if (place) this.add(words, place);
  }

  private add(words: HTMLInputElement, place: { page: number; x: number; y: number }): void {
    const id = this.viewer().notes.add({ kind: 'text', text: words.value, ...place });
    if (id) words.value = '';
  }

  private async save(): Promise<void> {
    const { notes } = this.viewer();
    const data = notes.export();
    if (!data) return;
    const isKept = await keepNotes(KEY, data);
    this.refused.set(!isKept);
    // What the reader changed meanwhile stays unsaved.
    if (isKept) notes.markSaved(data);
  }
}
