import type { PDFPageProxy } from 'pdfjs-dist';

import type { WjPdfNote, WjPdfNoteLayer } from './note-types';
import type { NotesView, NotesViewOptions } from './notes-view';
import type { Part } from './part';
import { signal, type Signal } from './signals';
import type { Watch } from './watch';

/** The part of the library that draws the notes. An app without notes never downloads it. */
export type NotesPart = Part<typeof import('./notes-view')>;

export const NO_NOTES: readonly WjPdfNote[] = [];

export interface PageNotesOptions extends Omit<NotesViewOptions, 'drawnEarly'> {
  /** Those of the page, from the lowest. None while the page is far. */
  readonly notes: Signal<readonly WjPdfNote[]>;
  readonly part: NotesPart;
  readonly watch: Watch;
  /** Those of all the pages, from 1: this page adds its own. */
  readonly views: Map<number, NotesView>;
  /** The page shows the notes of this moment. */
  readonly drawn: () => void;
}

/** The notes that the reader sees, for each page, from the lowest. */
export function notesByPage(
  layers: readonly WjPdfNoteLayer[],
  notes: readonly WjPdfNote[],
): ReadonlyMap<number, readonly WjPdfNote[]> {
  const visible = new Set(layers.filter((layer) => layer.visible).map(({ id }) => id));
  const pages = new Map<number, WjPdfNote[]>();
  for (const note of notes) {
    if (visible.has(note.layer)) {
      const page = pages.get(note.page);
      if (page) {
        page.push(note);
      } else {
        pages.set(note.page, [note]);
      }
    }
  }
  return pages;
}

/** Whether the two have the same notes: one that changes is a new object. */
export function isSameNotes(a: readonly WjPdfNote[], b: readonly WjPdfNote[]): boolean {
  return a === b || (a.length === b.length && a.every((note, index) => note === b[index]));
}

/** Keeps the notes of a page in its sheet. Returns what takes them away. */
export function showNotes(
  sheet: HTMLElement,
  page: PDFPageProxy,
  { notes, part, watch, views, drawn, ...options }: PageNotesOptions,
): () => void {
  const { pageNumber } = page;
  let view: NotesView | null = null;
  let wanted = NO_NOTES;
  let isStopped = false;
  // How many times a change was drawn before this page was told of it. An undo may come before that too:
  // then the notes are those of the last time, and only this says that they are to be drawn again.
  const early = signal(0);
  const drawnEarly = () => early.update((count) => count + 1);
  const show = ({ NotesView: View }: typeof import('./notes-view')) => {
    if (!view) {
      view = new View(sheet, page, { ...options, drawnEarly });
      views.set(pageNumber, view);
    }
    view.update(wanted);
    drawn();
  };
  const read = () => ({ now: notes(), early: early() });
  const stopNotes = watch(read, ({ now }) => {
    wanted = now;
    if (view || !now.length) {
      view?.update(now);
      drawn();
    } else {
      void part.get().then((module) => {
        if (module && !isStopped) {
          show(module);
        }
      });
    }
  });
  const stopPicked = watch(options.picked, () => view?.showFrame());
  // The frame turns with the page, and the bar does not.
  const stopTurn = watch(options.turn, () => view?.showFrame());
  return () => {
    isStopped = true;
    stopNotes();
    stopPicked();
    stopTurn();
    view?.remove();
    if (view && views.get(pageNumber) === view) {
      views.delete(pageNumber);
    }
  };
}
