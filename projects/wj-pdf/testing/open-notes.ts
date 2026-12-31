import type { PDFDocumentProxy } from 'pdfjs-dist';

import { Notes } from '../src/core/notes';
import { signal } from '../src/core/signals';
import { NEW } from './note-samples';

/** A document as the notes see one. */
export const documentOf = (fingerprint = 'one', revision: string | null = null, numPages = 3) =>
  ({ fingerprints: [fingerprint, revision], numPages }) as unknown as PDFDocumentProxy;

/** The notes over a document, with short ways to write and to read them. */
export function openNotes(document: PDFDocumentProxy | null = documentOf()) {
  const opened = signal(document);
  let word = 'My notes';
  const shown: string[] = [];
  const written: string[][] = [];
  const notes = new Notes({
    document: opened,
    layerName: () => word,
    show: ({ id }) => shown.push(id),
    placeAt: (x, y) => ({ page: 1, x, y, rotation: 0 }),
    picture: async (file) => (file.size ? NEW.picture : null),
    write: async (all) => {
      written.push(all.map(({ id }) => id));
      return new Uint8Array(all.length);
    },
  });
  return {
    notes,
    /** Those where the reader was brought. */
    shown,
    /** Those that were to go in a PDF, each time. */
    written,
    opened,
    say: (name: string) => (word = name),
    ids: () => notes.notes().map(({ id }) => id),
    layers: () => notes.layers().map(({ id }) => id),
    /** A text with this id, in this layer. */
    write: (id: string, layer?: string) => notes.add({ ...NEW.text, id, layer }),
  };
}

/** Data as `export()` gives it for that document, with these members in the place of the good ones. */
export const dataOf = (layers: unknown, notes: unknown, members: object = {}) => ({
  format: 'wj-pdf-notes',
  version: 1,
  document: { fingerprint: 'one', revision: null, pages: 3 },
  layers,
  notes,
  ...members,
});
