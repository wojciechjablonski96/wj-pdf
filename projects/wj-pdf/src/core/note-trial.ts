import { weightOf } from './note-check';
import type { NoteMove, NoteStore } from './note-store';
import type { WjPdfNote, WjPdfNoteLayer } from './note-types';

/** What was done at once, in order. */
export type Step = readonly NoteMove[];

/** Follows the moves of a step without making them, to know whether they can be made. */
export class NoteTrial {
  /** How many notes are in each layer. `null` for one that does not exist. */
  private readonly sizes = new Map<string, number | null>();
  private readonly names = new Map<string, string>();
  private readonly notes = new Map<string, WjPdfNote | null>();
  private layerCount = 0;
  private noteCount = 0;
  private characters = 0;
  private numbers = 0;

  constructor(private readonly store: NoteStore) {}

  isPossible(step: Step): boolean {
    if (!step.every((move) => (move.of === 'note' ? this.moveNote(move) : this.moveLayer(move)))) {
      return false;
    }
    const weight = { characters: this.characters, numbers: this.numbers };
    return this.store.hasRoom(this.noteCount, weight, this.layerCount);
  }

  /** `false` when the note is not as the step left it, or its layer is not there or not open. */
  private moveNote({ from, to }: Extract<NoteMove, { of: 'note' }>): boolean {
    const id = (from ?? to)?.value.id ?? '';
    const now = this.notes.has(id) ? this.notes.get(id) : this.store.note(id);
    if (now !== (from?.value ?? null)) return false;
    this.notes.set(id, to?.value ?? null);
    return this.count(from?.value, -1) && this.count(to?.value, 1);
  }

  private count(note: WjPdfNote | undefined, sign: 1 | -1): boolean {
    if (!note) return true;
    const size = this.sizeOf(note.layer);
    if (size === null || !this.isOpen(note.layer)) return false;
    this.sizes.set(note.layer, size + sign);
    const { characters, numbers } = weightOf(note);
    this.noteCount += sign;
    this.characters += sign * characters;
    this.numbers += sign * numbers;
    return true;
  }

  /** What is seen, and what the reader may do, are not in the steps: only the name must be the same. */
  private moveLayer({ from, to }: Extract<NoteMove, { of: 'layer' }>): boolean {
    const value = (from ?? to)?.value as WjPdfNoteLayer;
    const { id } = value;
    const size = this.sizeOf(id);
    if ((size === null) === (from !== null)) return false;
    if ((this.store.layer(id) ?? value).access !== 'open') return false;
    if (from && (this.names.get(id) ?? this.store.layer(id)?.name) !== from.value.name)
      return false;
    if (to) {
      this.names.set(id, to.value.name);
      this.sizes.set(id, size ?? 0);
    } else if (size === 0) {
      this.sizes.set(id, null);
    } else {
      // Somebody has put a note in it since.
      return false;
    }
    this.layerCount += Number(!!to) - Number(!!from);
    return true;
  }

  /** One that is not there yet comes with the step, which has looked at it. */
  private isOpen(layer: string): boolean {
    return (this.store.layer(layer)?.access ?? 'open') === 'open';
  }

  private sizeOf(layer: string): number | null {
    const size = this.sizes.get(layer);
    if (size !== undefined) return size;
    return this.store.layer(layer) ? this.store.sizeOf(layer) : null;
  }
}
