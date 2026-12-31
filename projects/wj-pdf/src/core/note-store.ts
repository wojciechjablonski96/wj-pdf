import { MAX_LAYERS, MAX_NOTES, MAX_WEIGHT, weightOf, type Weight } from './note-check';
import type { WjPdfNote, WjPdfNoteLayer } from './note-types';

/** A value and its place among the others of its list. */
interface Spot<T> {
  readonly value: T;
  readonly index: number;
}

export type LayerSpot = Spot<WjPdfNoteLayer>;

/** From one state to another of one thing. `null` where it does not exist. */
interface Swap<T> {
  readonly from: Spot<T> | null;
  readonly to: Spot<T> | null;
}

/** A change of one note, or of one layer without its notes. */
export type NoteMove =
  ({ readonly of: 'note' } & Swap<WjPdfNote>) | ({ readonly of: 'layer' } & Swap<WjPdfNoteLayer>);

interface Group {
  layer: WjPdfNoteLayer;
  readonly notes: WjPdfNote[];
}

/** Whether it changes where it is, wherever that is now. */
function isInPlace(from: Spot<unknown>, to: Spot<unknown>): boolean {
  return from.index === to.index;
}

export function reversed(moves: readonly NoteMove[]): NoteMove[] {
  return moves
    .map(({ from, to, ...move }) => ({ ...move, from: to, to: from }) as NoteMove)
    .reverse();
}

/**
 * The layers and the notes of one document. It trusts what it is given: the checks come before. Its
 * methods give the moves that were made, for the undo.
 */
export class NoteStore {
  /** From the lowest to the highest. */
  private groups: Group[] = [];
  private readonly byId = new Map<string, WjPdfNote>();
  /** Kept until they change, so that who reads one is not told of the other. */
  private allLayers: readonly WjPdfNoteLayer[] | null = null;
  private allNotes: readonly WjPdfNote[] | null = null;
  private characters = 0;
  private numbers = 0;

  layers(): readonly WjPdfNoteLayer[] {
    this.allLayers ??= Object.freeze(this.groups.map(({ layer }) => layer));
    return this.allLayers;
  }

  notes(): readonly WjPdfNote[] {
    this.allNotes ??= Object.freeze(this.groups.flatMap(({ notes }) => notes));
    return this.allNotes;
  }

  layer(id: string): WjPdfNoteLayer | null {
    return this.group(id)?.layer ?? null;
  }

  note(id: string): WjPdfNote | null {
    return this.byId.get(id) ?? null;
  }

  /** How many notes are in a layer. */
  sizeOf(layer: string): number {
    return this.group(layer)?.notes.length ?? 0;
  }

  /** Whether there is room for this, in the place of what goes away. */
  hasRoom(notes: number, weight: Weight, layers = 0): boolean {
    return (
      this.groups.length + layers <= MAX_LAYERS &&
      this.byId.size + notes <= MAX_NOTES &&
      this.characters + weight.characters <= MAX_WEIGHT.characters &&
      this.numbers + weight.numbers <= MAX_WEIGHT.numbers
    );
  }

  /** Over the others. */
  addLayer(layer: WjPdfNoteLayer): NoteMove[] {
    return this.make([
      { of: 'layer', from: null, to: { value: layer, index: this.groups.length } },
    ]);
  }

  /** The layer has the same id, and stays where it is unless there is an `index`. */
  changeLayer(value: WjPdfNoteLayer, index?: number): NoteMove[] {
    const from = this.spotOfLayer(value.id);
    return from
      ? this.make([{ of: 'layer', from, to: { value, index: index ?? from.index } }])
      : [];
  }

  removeLayer(id: string): NoteMove[] {
    const moves: NoteMove[] = this.clear(id);
    return [...moves, ...this.make([{ of: 'layer', from: this.spotOfLayer(id), to: null }])];
  }

  /** Takes away the notes of a layer, from the last one. */
  clear(id: string): NoteMove[] {
    const notes = this.group(id)?.notes ?? [];
    return this.make(
      notes
        .map((value, index): NoteMove => ({ of: 'note', from: { value, index }, to: null }))
        .reverse(),
    );
  }

  /** Over the others of its layer. */
  add(value: WjPdfNote): NoteMove[] {
    return this.make([{ of: 'note', from: null, to: { value, index: this.sizeOf(value.layer) } }]);
  }

  /** In its place, or over the others when it goes to another layer. */
  change(value: WjPdfNote): NoteMove[] {
    const from = this.spotOf(value.id);
    if (!from) return [];
    const index = from.value.layer === value.layer ? from.index : this.sizeOf(value.layer);
    return this.make([{ of: 'note', from, to: { value, index } }]);
  }

  remove(id: string): NoteMove[] {
    return this.make([{ of: 'note', from: this.spotOf(id), to: null }]);
  }

  /** Makes the moves in this order. The caller knows that they can be made. */
  make(moves: NoteMove[]): NoteMove[] {
    for (const move of moves) {
      if (move.of === 'note') {
        this.swapNote(move);
      } else {
        this.swapLayer(move);
      }
    }
    return moves;
  }

  private swapNote({ from, to }: Swap<WjPdfNote>): void {
    this.allNotes = null;
    let index = to?.index ?? 0;
    if (from) {
      const notes = this.group(from.value.layer)?.notes ?? [];
      // Most changes are of the last notes. The place may be another one now, the note is the same.
      const now = notes.lastIndexOf(from.value);
      if (now >= 0) notes.splice(now, 1);
      if (to && isInPlace(from, to) && to.value.layer === from.value.layer) index = now;
      this.byId.delete(from.value.id);
      this.weigh(from.value, -1);
    }
    if (to) {
      this.group(to.value.layer)?.notes.splice(index, 0, to.value);
      this.byId.set(to.value.id, to.value);
      this.weigh(to.value, 1);
    }
  }

  private swapLayer({ from, to }: Swap<WjPdfNoteLayer>): void {
    const group = from ? this.group(from.value.id) : undefined;
    this.allLayers = null;
    if (group && from && to && isInPlace(from, to)) {
      group.layer = to.value;
      return;
    }
    if (group?.notes.length) this.allNotes = null;
    this.groups = this.groups.filter((other) => other !== group);
    if (to) {
      this.groups.splice(to.index, 0, { layer: to.value, notes: group?.notes ?? [] });
    }
  }

  private weigh(note: WjPdfNote, sign: 1 | -1): void {
    const { characters, numbers } = weightOf(note);
    this.characters += sign * characters;
    this.numbers += sign * numbers;
  }

  private group(id: string): Group | undefined {
    return this.groups.find(({ layer }) => layer.id === id);
  }

  private spotOf(id: string): Spot<WjPdfNote> | null {
    const value = this.byId.get(id);
    return value ? { value, index: this.group(value.layer)?.notes.lastIndexOf(value) ?? 0 } : null;
  }

  private spotOfLayer(id: string): Spot<WjPdfNoteLayer> | null {
    const index = this.groups.findIndex(({ layer }) => layer.id === id);
    return index < 0 ? null : { value: this.groups[index].layer, index };
  }
}
