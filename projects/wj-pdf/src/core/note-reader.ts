import { checkLayer, checkNote, isRecord, MAX_LAYERS, MAX_NOTES, weightOf } from './note-check';
import { NoteStore } from './note-store';
import type { WjPdfNoteLayer, WjPdfNotesApplied } from './note-types';

export const FORMAT = 'wj-pdf-notes';
export const VERSION = 1;

/** How far a list is looked at. JSON as long as that is not ours, and other lists cost nothing to make. */
const MAX_LOOKED = 10 * MAX_NOTES;

/** Which document the notes belong to: the identifier of the file, and that of its last save. */
export interface DocumentMark {
  readonly fingerprint: string;
  readonly revision: string | null;
  readonly pages: number;
}

type Sameness = NonNullable<WjPdfNotesApplied['document']>;

/** Data in the right form. What is in its lists is not checked yet. */
interface Envelope {
  readonly document: Sameness;
  readonly layers: readonly unknown[];
  readonly notes: readonly unknown[];
}

interface Filled {
  readonly store: NoteStore;
  /** The `id` of the layers that came in. */
  readonly layers: ReadonlySet<string>;
  readonly notes: number;
  readonly skipped: number;
}

function samenessOf(document: Readonly<Record<string, unknown>>, mark: DocumentMark): Sameness {
  if (document['fingerprint'] !== mark.fingerprint) return 'other';
  const isSame =
    (document['revision'] ?? null) === mark.revision && document['pages'] === mark.pages;
  return isSame ? 'same' : 'changed';
}

/** Looks at the form of data that nobody has checked, or tells why it cannot be used. */
export function openData(
  data: unknown,
  mark: DocumentMark,
): Envelope | 'unknown-format' | 'newer-version' {
  if (!isRecord(data) || data['format'] !== FORMAT) return 'unknown-format';
  const { version, document, layers, notes } = data;
  if (typeof version === 'number' && version > VERSION) return 'newer-version';
  if (version !== VERSION || !isRecord(document)) return 'unknown-format';
  if (!Array.isArray(layers) || !Array.isArray(notes)) return 'unknown-format';
  return { document: samenessOf(document, mark), layers, notes };
}

/**
 * A new store with the layers and the notes that are good. What is in `before` stays, but for the
 * layers that come in again: each takes the place of the old one. With `only`, the layers with another
 * `id` are not looked at, nor are their notes.
 */
export function fill(
  data: Pick<Envelope, 'layers' | 'notes'>,
  before: NoteStore,
  pages: number,
  newId: () => string,
  only?: readonly string[],
): Filled {
  const store = new NoteStore();
  const { layers, skipped: skippedLayers } = readLayers(wanted(data.layers, 'id', only), before);
  const values = wanted(data.notes, 'layer', only);
  for (const layer of before.layers()) {
    store.addLayer(layers.get(layer.id) ?? layer);
  }
  for (const layer of layers.values()) {
    if (!store.layer(layer.id)) store.addLayer(layer);
  }
  for (const note of before.notes()) {
    if (!layers.has(note.layer)) store.add(note);
  }
  const ids = new Set<string>();
  for (const value of values.looked) {
    const note = checkNote(value, pages);
    if (note && layers.has(note.layer) && !ids.has(note.id) && store.hasRoom(1, weightOf(note))) {
      ids.add(note.id);
      // Only a note of a layer that stays can have it already.
      store.add(store.note(note.id) ? Object.freeze({ ...note, id: newId() }) : note);
    }
  }
  const skippedNotes = values.count - ids.size;
  return {
    store,
    layers: new Set(layers.keys()),
    notes: ids.size,
    skipped: skippedLayers + skippedNotes,
  };
}

/** What of a list to look at, and how much there is of it. */
interface Wanted {
  readonly looked: readonly unknown[];
  readonly count: number;
}

function wanted(values: readonly unknown[], member: string, only?: readonly string[]): Wanted {
  const start = values.slice(0, MAX_LOOKED);
  const looked = only
    ? start.filter((value) => isRecord(value) && only.includes(value[member] as string))
    : start;
  return { looked, count: looked.length + values.length - start.length };
}

function readLayers({ looked, count }: Wanted, before: NoteStore) {
  const layers = new Map<string, WjPdfNoteLayer>();
  let free = MAX_LAYERS - before.layers().length;
  for (const value of looked) {
    const layer = checkLayer(value);
    if (!layer || layers.has(layer.id)) continue;
    if (!before.layer(layer.id)) {
      if (free === 0) continue;
      free--;
    }
    layers.set(layer.id, layer);
  }
  return { layers, skipped: count - layers.size };
}
