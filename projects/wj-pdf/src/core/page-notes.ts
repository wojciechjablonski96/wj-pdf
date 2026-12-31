import type { PDFPageProxy } from 'pdfjs-dist';

import type { WjPdfNote, WjPdfNoteLayer } from './note-types';
import type { NotesView, NotesViewOptions } from './notes-view';
import type { Part } from './part';
import type { Signal } from './signals';
import type { Watch } from './watch';

/** The part of the library that draws the notes. An app without notes never downloads it. */
export type NotesPart = Part<typeof import('./notes-view')>;

export const NO_NOTES: readonly WjPdfNote[] = [];

export interface PageNotesOptions extends NotesViewOptions {
  /** Those of the page, from the lowest. None while the page is far. */
  readonly notes: Signal<readonly WjPdfNote[]>;
  readonly part: NotesPart;
  readonly watch: Watch;
  /** Those of all the pages, from 1: this page adds its own. */
  readonly views: Map<number, NotesView>;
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
  { notes, part, watch, views, ...options }: PageNotesOptions,
): () => void {
  const { pageNumber } = page;
  let view: NotesView | null = null;
  let wanted = NO_NOTES;
  let isStopped = false;
  const show = ({ NotesView: View }: typeof import('./notes-view')) => {
    if (!view) {
      view = new View(sheet, page, options);
      views.set(pageNumber, view);
    }
    view.update(wanted);
  };
  const stopNotes = watch(notes, (now) => {
    wanted = now;
    if (view) {
      view.update(now);
    } else if (now.length) {
      void part.get().then((module) => {
        if (module && !isStopped) {
          show(module);
        }
      });
    }
  });
  const stopPicked = watch(options.picked, () => view?.showFrame());
  return () => {
    isStopped = true;
    stopNotes();
    stopPicked();
    view?.remove();
    if (view && views.get(pageNumber) === view) {
      views.delete(pageNumber);
    }
  };
}
