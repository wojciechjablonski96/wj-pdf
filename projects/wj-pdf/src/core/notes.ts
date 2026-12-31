import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { NewPicture } from './new-picture';
import { newId } from './new-id';
import { checkLayer, checkNote, isName, isRecord, weightOf } from './note-check';
import { NoteHistory, touches } from './note-history';
import { fill, FORMAT, openData, VERSION, type DocumentMark } from './note-reader';
import { NoteStore, type NoteMove } from './note-store';
import { NOTE_STYLE, startOf } from './note-style';
import type {
  WjPdfNewNote,
  WjPdfNewNoteLayer,
  WjPdfNote,
  WjPdfNoteChange,
  WjPdfNoteLayer,
  WjPdfNoteLayerChange,
  WjPdfNotePlace,
  WjPdfNotesApplied,
  WjPdfNotesApplyOptions,
  WjPdfNotesData,
  WjPdfNotesExportOptions,
  WjPdfNotesStatus,
  WjPdfNoteColors,
  WjPdfNoteStyle,
  WjPdfNoteTool,
} from './note-types';
import {
  batch,
  computed,
  linkedSignal,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from './signals';
import { authorOf, showCurrentLayer } from './tool-notes';

/**
 * The notes over the open document. Another document forgets them. A method that cannot do what it
 * is asked changes nothing, and says so with `false` or `null`.
 */
export interface WjPdfNotes {
  /** From the lowest to the highest. */
  readonly layers: Signal<readonly WjPdfNoteLayer[]>;
  /** Those of all the layers. In a layer, the last one is over the others. */
  readonly notes: Signal<readonly WjPdfNote[]>;
  /** The layer where the reader writes. `null`: the next note without a layer makes one. */
  readonly currentLayer: Signal<string | null>;
  /** What a new note begins with. A wrong value counts as the one of the library. */
  readonly style: WritableSignal<WjPdfNoteStyle>;
  /**
   * What the reader chooses the colour from, in the toolbar and in the bar of the next note that is
   * selected. A wrong colour is left out. That of `style` stays as it is: change it too, if it is not
   * among them.
   */
  readonly colors: WritableSignal<WjPdfNoteColors>;
  /**
   * What the reader is writing with. It stays on until `Escape`, and is `null` again with another
   * document. A wrong value counts as `null`.
   */
  readonly tool: WritableSignal<WjPdfNoteTool | null>;
  /** Written in each new note of the reader. One without a name in it counts as `null`. */
  readonly author: WritableSignal<string | null>;
  /** Only a layer that is open can be the current one. */
  setCurrentLayer(id: string | null): boolean;

  /** Over the others. Its `id`. */
  addLayer(layer?: WjPdfNewNoteLayer): string | null;
  changeLayer(id: string, change: WjPdfNoteLayerChange): boolean;
  /** `index` is from 0, the lowest, and counted without the layer that moves. */
  moveLayer(id: string, index: number): boolean;
  /** Its notes go with it. */
  removeLayer(id: string): boolean;

  /** Without a `layer` it goes in the current one, or in a new one. Its `id`. */
  add(note: WjPdfNewNote): string | null;
  /** Makes all of the change, or nothing. With `layer` the note goes to another layer. */
  change(id: string, change: WjPdfNoteChange): boolean;
  remove(id: string): boolean;

  /**
   * The note that the reader has chosen, which has a frame. `null` when there is none, and as soon as it is
   * deleted or hidden.
   */
  readonly selected: Signal<string | null>;
  /** Also one of a layer that is not open. `null` for none. It does not bring the reader there. */
  select(id: string | null): boolean;
  /**
   * Selects a note and brings the reader to it. With `focus` the note also gets the focus, as soon as it
   * is on its page: the keys then move it and delete it. `false` when its layer is hidden.
   */
  goTo(id: string, options?: { readonly focus?: boolean }): boolean;
  /**
   * The place in the document under a point of the window, as in `clientX` and `clientY` of an event.
   * `null` when the reader sees no page there.
   */
  placeAt(clientX: number, clientY: number): WjPdfNotePlace | null;

  /**
   * Puts the picture in this file, a PNG, a JPEG or a WebP, in the middle of what the reader sees, and
   * selects it. The current layer is shown. The picture is drawn again, without what else is in the
   * file, and a large one is made smaller. Resolves to the `id` of its note, or to `null` when the
   * file is not such a picture, when it is too large, or when there is no page or no room for it.
   *
   * `width` is in points, as the reader sees the page, and at most what is seen. Without it, the
   * picture is as large as the browser would show it, and takes at most half of what is seen.
   */
  addPicture(
    file: Blob,
    options?: { readonly alt?: string; readonly width?: number },
  ): Promise<string | null>;

  /**
   * One step of the undo for all that `run` does before it returns, or none with `undo: false`. What
   * comes after an `await` in it is not in the step.
   */
  edit(run: () => void, options?: { readonly undo?: boolean }): void;
  readonly canUndo: Signal<boolean>;
  readonly canRedo: Signal<boolean>;
  /** Passes over what touches a layer that is not open, or something changed since in another way. */
  undo(): boolean;
  redo(): boolean;

  /** The notes as plain data, to save. `null` without a document. */
  export(options?: WjPdfNotesExportOptions): WjPdfNotesData | null;
  /**
   * The bytes of the file with the notes that are shown in it, for any program: from there they do not
   * come back as notes of a layer. With `layers` those of these layers, also hidden ones. It waits and
   * fails like `viewer.getData()`, and gives `null` like it.
   */
  toPdf(options?: { readonly layers?: readonly string[] }): Promise<Uint8Array | null>;
  /** Takes data from `export()`, which may come from anywhere: what is wrong in it is left out. */
  apply(data: unknown, options?: WjPdfNotesApplyOptions): WjPdfNotesApplied;
  /** Whether there is something to save. */
  readonly unsaved: Signal<boolean>;
  /**
   * Whether an `apply()` refused its data or left something out. Saving now would lose it. It ends when
   * other data takes the place of all the notes, or with `markSaved()`.
   */
  readonly incomplete: Signal<boolean>;
  /** Tells that this data is safe. `false` when it is not a whole `export()` of this document. */
  markSaved(data: WjPdfNotesData): boolean;
}

export interface NotesOptions {
  readonly document: Signal<PDFDocumentProxy | null>;
  /** The name of a layer that has none, in the language of the reader. */
  readonly layerName: () => string;
  /** Brings the reader to a note, which is in a layer that is shown, and the focus too if it is asked. */
  readonly show: (note: WjPdfNote, isFocused: boolean) => void;
  readonly placeAt: (clientX: number, clientY: number) => WjPdfNotePlace | null;
  /** What a note of the picture in this file has, in the middle of what the reader sees. */
  readonly picture: (file: Blob, width?: number) => Promise<NewPicture | null>;
  /** The file of the document of this moment, with these notes. */
  readonly write: (notes: readonly WjPdfNote[]) => Promise<Uint8Array | null>;
}

/** What the reader has just done, for who does not see it. */
export type NoteDeed =
  | 'highlighted'
  | 'notHighlighted'
  | 'written'
  | 'notWritten'
  | 'notDrawn'
  | 'noteDeleted'
  | 'undone'
  | 'redone';

/** The selected note, and whether the reader can change it: the app always can. */
export interface PickedNote {
  readonly note: WjPdfNote;
  readonly isOpen: boolean;
}

/** `count` tells two that are the same apart. */
export interface NoteSaid {
  readonly what: NoteDeed;
  readonly count: number;
}

/** What is being done as one step. */
interface Step {
  readonly isKept: boolean;
  /** The one around it. */
  readonly outer: Step | null;
  moves: NoteMove[];
}

/** An `export()`, which changes it had in it, and what was missing. */
interface Exported {
  readonly state: State;
  readonly work: number;
  readonly losses: number;
}

/** All that belongs to one document, and goes away with it. */
interface State {
  readonly mark: DocumentMark;
  store: NoteStore;
  history: NoteHistory;
  step: Step | null;
  /** Goes up when anything changes. */
  readonly version: WritableSignal<number>;
  /** Goes up when something to save changes. */
  readonly work: WritableSignal<number>;
  readonly savedWork: WritableSignal<number>;
  /** The layer that was chosen. It may be gone, or closed. */
  readonly chosen: WritableSignal<string | null>;
  /** The note that was selected. */
  readonly picked: WritableSignal<string | null>;
  readonly said: WritableSignal<NoteSaid | null>;
  /** Goes up when an `apply()` does not take everything. */
  readonly losses: WritableSignal<number>;
  /** Those that do not matter any more. */
  readonly pastLosses: WritableSignal<number>;
}

const NO_NAME = 'Notes';

function newState({ fingerprints, numPages }: PDFDocumentProxy): State {
  const [fingerprint, revision] = fingerprints;
  return {
    mark: Object.freeze({
      fingerprint: fingerprint ?? '',
      revision: revision ?? null,
      pages: numPages,
    }),
    store: new NoteStore(),
    history: new NoteHistory(),
    step: null,
    version: signal(0),
    work: signal(0),
    savedWork: signal(0),
    chosen: signal<string | null>(null),
    picked: signal<string | null>(null),
    said: signal<NoteSaid | null>(null),
    losses: signal(0),
    pastLosses: signal(0),
  };
}

const isGiven = (value: unknown) => value !== undefined && value !== null;

/** Without the members that are there but say nothing, which would hide what is under them. */
function givenIn(value: object): object {
  return Object.fromEntries(Object.entries(value).filter(([, member]) => isGiven(member)));
}

/** Whether the members that never change are left out, or the same. */
function isOf(old: object, change: object, names: readonly string[]): boolean {
  const [is, given] = [old, change] as Readonly<Record<string, unknown>>[];
  return names.every((name) => !isGiven(given[name]) || given[name] === is[name]);
}

/** Whether nothing of the change was left out because it does not belong there. */
function hasAll(result: object, change: object): boolean {
  return Object.keys(givenIn(change)).every((name) => Object.hasOwn(result, name));
}

/** Whether the two say the same, but for the date of the last change. */
function isSame(a: WjPdfNote, b: WjPdfNote): boolean {
  const [first, second] = [a, b] as unknown as Readonly<Record<string, unknown>>[];
  const names = new Set([...Object.keys(a), ...Object.keys(b)]);
  names.delete('changed');
  return [...names].every((name) => {
    const [one, other] = [first[name], second[name]];
    return one === other || (Array.isArray(one) && JSON.stringify(one) === JSON.stringify(other));
  });
}

/** The notes of the layers that are shown. */
function shownIn(store: NoteStore): WjPdfNote[] {
  const layers = new Set(
    store
      .layers()
      .filter(({ visible }) => visible)
      .map(({ id }) => id),
  );
  return store.notes().filter(({ layer }) => layers.has(layer));
}

export class Notes implements WjPdfNotes {
  readonly style = signal<WjPdfNoteStyle>(NOTE_STYLE);
  readonly colors = signal<WjPdfNoteColors>({});
  readonly tool: WritableSignal<WjPdfNoteTool | null> = linkedSignal({
    source: () => this.options.document(),
    computation: () => null,
  });
  readonly author = signal<string | null>(null);

  /** Made again for each document, so that no method can meet the notes of another one. */
  private readonly state: Signal<State | null> = computed(() => {
    const document = this.options.document();
    return document && newState(document);
  });

  readonly layers: Signal<readonly WjPdfNoteLayer[]> = this.read([], ({ store }) => store.layers());
  readonly notes: Signal<readonly WjPdfNote[]> = this.read([], ({ store }) => store.notes());
  readonly currentLayer: Signal<string | null> = this.read(null, currentIn);
  readonly selected: Signal<string | null> = this.read(null, ({ picked }) => picked());
  /** The same, for who draws its frame and moves it. */
  readonly picked: Signal<PickedNote | null> = this.read(null, ({ store, picked }) => {
    const id = picked();
    const note = id === null ? null : store.note(id);
    return note && { note, isOpen: store.layer(note.layer)?.access === 'open' };
  });
  /** Another object after `apply()`, and with another document. */
  readonly origin: Signal<object | null> = this.read(null, ({ store }) => store);
  /** What to say to the reader. */
  readonly said: Signal<NoteSaid | null> = this.read(null, ({ said }) => said());
  readonly canUndo: Signal<boolean> = this.read(false, ({ history, store }) =>
    history.canUndo(store),
  );
  readonly canRedo: Signal<boolean> = this.read(false, ({ history, store }) =>
    history.canRedo(store),
  );
  readonly unsaved: Signal<boolean> = this.read(
    false,
    (state) => state.work() !== state.savedWork(),
  );
  readonly incomplete: Signal<boolean> = this.read(
    false,
    (state) => state.losses() !== state.pastLosses(),
  );

  private readonly exported = new WeakMap<object, Exported>();

  constructor(private readonly options: NotesOptions) {}

  setCurrentLayer(id: string | null): boolean {
    return this.act(false, ({ store, chosen }) => {
      if (id !== null && store.layer(id)?.access !== 'open') return false;
      chosen.set(id);
      return true;
    });
  }

  addLayer(layer: WjPdfNewNoteLayer = {}): string | null {
    return this.act(null, (state) => {
      const good = isRecord(layer) ? this.newLayer(layer) : null;
      if (!good || state.store.layer(good.id) || !hasRoomForLayer(state.store)) return null;
      this.done(state, state.store.addLayer(good));
      return good.id;
    });
  }

  changeLayer(id: string, change: WjPdfNoteLayerChange): boolean {
    return this.act(false, (state) => {
      const old = state.store.layer(id);
      const good = old && isRecord(change) ? checkLayer({ ...old, ...givenIn(change) }) : null;
      if (!old || !good || good.id !== id || !hasAll(good, change)) return false;
      const moves = state.store.changeLayer(good);
      if (good.name !== old.name) {
        this.done(state, moves);
      } else if (good.access !== old.access) {
        this.changed(state);
      } else if (good.visible !== old.visible) {
        this.shown(state);
      }
      if (good.access !== 'open') this.leave(state, id);
      return true;
    });
  }

  moveLayer(id: string, index: number): boolean {
    return this.act(false, (state) => {
      const layers = state.store.layers();
      const old = layers.findIndex((layer) => layer.id === id);
      if (old < 0 || !Number.isInteger(index) || index < 0 || index >= layers.length) return false;
      if (index !== old) this.done(state, state.store.changeLayer(layers[old], index));
      return true;
    });
  }

  removeLayer(id: string): boolean {
    return this.act(false, (state) => {
      if (!state.store.layer(id)) return false;
      this.done(state, state.store.removeLayer(id));
      this.leave(state, id);
      return true;
    });
  }

  add(note: WjPdfNewNote): string | null {
    return this.addAll([note])?.[0] ?? null;
  }

  /** All of them in one step of the undo, or none. Their `id`s, in this order. */
  addAll(notes: readonly WjPdfNewNote[]): string[] | null {
    return this.act(null, (state) => {
      const { store, chosen } = state;
      const current = untracked(this.currentLayer);
      const made = current === null ? this.newLayer({}) : null;
      const good: WjPdfNote[] = [];
      const weight = { characters: 0, numbers: 0 };
      for (const given of notes) {
        const name = isRecord(given) ? (given.layer ?? current) : null;
        const layer = name === null ? made : store.layer(name);
        const note = layer && isRecord(given) && this.newNote(given, layer.id, state.mark.pages);
        if (!note || store.note(note.id)) return null;
        const { characters, numbers } = weightOf(note);
        weight.characters += characters;
        weight.numbers += numbers;
        good.push(note);
      }
      const isNew = made !== null && good.some(({ layer }) => layer === made.id);
      if (!store.hasRoom(good.length, weight, Number(isNew))) return null;
      const moves = isNew ? store.addLayer(made) : [];
      if (isNew) chosen.set(made.id);
      this.done(state, [...moves, ...good.flatMap((note) => store.add(note))]);
      return good.map(({ id }) => id);
    });
  }

  change(id: string, change: WjPdfNoteChange): boolean {
    return this.replace(id, change, false);
  }

  /** As `change()`, in the same step of the undo as the last change, if that was of this note. */
  changeMore(id: string, change: WjPdfNoteChange): boolean {
    return this.replace(id, change, true);
  }

  private replace(id: string, change: WjPdfNoteChange, isMore: boolean): boolean {
    return this.act(false, (state) => {
      const { store, mark } = state;
      const old = store.note(id);
      if (!old || !isRecord(change) || !isOf(old, change, ['id', 'kind', 'created'])) return false;
      const { kind, created } = old;
      const changed = new Date().toISOString();
      const good = checkNote({ ...old, ...change, id, kind, created, changed }, mark.pages);
      if (!good || !hasAll(good, change) || !store.layer(good.layer)) return false;
      if (isSame(old, good)) return true;
      const [before, after] = [weightOf(old), weightOf(good)];
      const more = {
        characters: after.characters - before.characters,
        numbers: after.numbers - before.numbers,
      };
      if (!store.hasRoom(0, more)) return false;
      this.done(state, store.change(good), isMore);
      return true;
    });
  }

  remove(id: string): boolean {
    return this.act(false, (state) => {
      if (!state.store.note(id)) return false;
      this.done(state, state.store.remove(id));
      return true;
    });
  }

  select(id: string | null): boolean {
    return this.act(false, ({ store, picked }) => {
      if (id !== null && !seenIn(store, id)) return false;
      picked.set(id);
      return true;
    });
  }

  goTo(id: string, options?: { readonly focus?: boolean }): boolean {
    return this.act(false, ({ store }) => {
      const note = this.select(id) && store.note(id);
      if (note) this.options.show(note, options?.focus === true);
      return !!note;
    });
  }

  say(what: NoteDeed): void {
    this.act(undefined, ({ said }) => said.set({ what, count: (said()?.count ?? 0) + 1 }));
  }

  placeAt(clientX: number, clientY: number): WjPdfNotePlace | null {
    return this.act(null, () => this.options.placeAt(clientX, clientY));
  }

  async addPicture(
    file: Blob,
    options?: { readonly alt?: string; readonly width?: number } | null,
  ): Promise<string | null> {
    const state = untracked(this.state);
    const picture = state && (await this.options.picture(file, options?.width));
    // Another document may have come meanwhile.
    if (!picture || state !== untracked(this.state)) {
      return null;
    }
    showCurrentLayer(this);
    const id = this.add({ ...picture, ...authorOf(this), alt: options?.alt });
    if (id !== null) this.select(id);
    return id;
  }

  edit(run: () => void, { undo = true }: { readonly undo?: boolean } = {}): void {
    const state = untracked(this.state);
    const outer = state?.step ?? null;
    // Inside a step that is kept, only one that is not kept is on its own.
    if (!state || (outer && (undo || !outer.isKept))) {
      run();
      return;
    }
    const step: Step = { isKept: undo, outer, moves: [] };
    state.step = step;
    try {
      run();
    } finally {
      state.step = outer;
      // An effect of the app that writes notes must not become a reader of them.
      untracked(() => {
        if (step.isKept) state.history.record(step.moves);
        this.shown(state);
      });
    }
  }

  undo(): boolean {
    return this.goBack((history, store) => history.undo(store));
  }

  redo(): boolean {
    return this.goBack((history, store) => history.redo(store));
  }

  export({ layers }: WjPdfNotesExportOptions = {}): WjPdfNotesData | null {
    return this.act(null, (state) => {
      const { mark, store, work, losses } = state;
      const isWanted = (id: string) => !layers || layers.includes(id);
      const data: WjPdfNotesData = Object.freeze({
        format: FORMAT,
        version: VERSION,
        document: mark,
        layers: Object.freeze(store.layers().filter(({ id }) => isWanted(id))),
        notes: Object.freeze(store.notes().filter(({ layer }) => isWanted(layer))),
      });
      if (!layers) this.exported.set(data, { state, work: work(), losses: losses() });
      return data;
    });
  }

  async toPdf({
    layers,
  }: { readonly layers?: readonly string[] } = {}): Promise<Uint8Array | null> {
    return this.act(null, ({ store }) => {
      const wanted = new Set(layers);
      return this.options.write(
        layers ? store.notes().filter(({ layer }) => wanted.has(layer)) : shownIn(store),
      );
    });
  }

  /** Whether a layer that is shown has notes. */
  hasShown(): boolean {
    return this.act(false, ({ store }) => shownIn(store).length > 0);
  }

  apply(
    data: unknown,
    { mode, anyDocument, layers: only }: WjPdfNotesApplyOptions = {},
  ): WjPdfNotesApplied {
    return this.act(refusal('no-document', null), (state) => {
      const opened = openData(data, state.mark);
      if (typeof opened === 'string') {
        this.lost(state);
        return refusal(opened, null);
      }
      const { document } = opened;
      if (document === 'other' && !anyDocument) {
        this.lost(state);
        return refusal('other-document', document);
      }
      const isWhole = mode !== 'layers';
      const before = isWhole ? new NoteStore() : state.store;
      const { store, layers, notes, skipped } = fill(opened, before, state.mark.pages, newId, only);
      state.store = store;
      for (let step = state.step; step; step = step.outer) {
        if (isWhole || touches(step.moves, layers)) step.moves = [];
      }
      if (isWhole) {
        state.history = new NoteHistory();
      } else {
        state.history.forget(layers);
      }
      state.chosen.set(null);
      if (isWhole) state.pastLosses.set(state.losses());
      if (skipped > 0) this.lost(state);
      if (isWhole || layers.size > 0) this.changed(state);
      if (isWhole) state.savedWork.set(state.work());
      return { status: 'applied', document, layers: layers.size, notes, skipped };
    });
  }

  markSaved(data: WjPdfNotesData): boolean {
    return this.act(false, (state) => {
      const exported = isRecord(data) ? this.exported.get(data) : undefined;
      if (exported?.state !== state) return false;
      // An older one may be told after a newer one.
      state.savedWork.set(Math.max(state.savedWork(), exported.work));
      state.pastLosses.set(Math.max(state.pastLosses(), exported.losses));
      return true;
    });
  }

  private goBack(go: (history: NoteHistory, store: NoteStore) => boolean): boolean {
    return this.act(false, (state) => {
      // What is being done is not in the history yet.
      if (state.step || !go(state.history, state.store)) return false;
      this.changed(state);
      return true;
    });
  }

  private newLayer(layer: WjPdfNewNoteLayer): WjPdfNoteLayer | null {
    const word = this.options.layerName();
    const name = isName(word) ? word : NO_NAME;
    const good = checkLayer({
      id: newId(),
      name,
      visible: true,
      access: 'open',
      ...givenIn(layer),
    });
    return good && hasAll(good, layer) ? good : null;
  }

  private newNote(note: WjPdfNewNote, layer: string, pages: number): WjPdfNote | null {
    const now = new Date().toISOString();
    const start = { id: newId(), ...startOf(note.kind, untracked(this.style)) };
    const own = { ...start, ...givenIn(note), layer, created: now, changed: now };
    const good = checkNote(own, pages);
    return good && hasAll(good, note) ? good : null;
  }

  /** The reader does not write in this layer any more, also when it is back. */
  private leave({ chosen }: State, layer: string): void {
    if (chosen() === layer) chosen.set(null);
  }

  /** Data that is not here, or not all of it. */
  private lost({ losses }: State): void {
    losses.set(losses() + 1);
  }

  /** Something that can be undone. */
  private done(state: State, moves: NoteMove[], isMore = false): void {
    if (state.step) {
      state.step.moves.push(...moves);
    } else if (isMore) {
      state.history.recordMore(moves);
    } else {
      state.history.record(moves);
    }
    this.changed(state);
  }

  /** Something that is worth saving. */
  private changed(state: State): void {
    state.work.set(state.work() + 1);
    this.shown(state);
  }

  private shown(state: State): void {
    const id = state.picked();
    if (id !== null && !seenIn(state.store, id)) state.picked.set(null);
    state.version.set(state.version() + 1);
  }

  /** Does something with the notes of the document of this moment, or answers without one. */
  private act<R>(without: R, run: (state: State) => R): R {
    return untracked(() => {
      const state = this.state();
      return state ? batch(() => run(state)) : without;
    });
  }

  private read<R>(without: R, get: (state: State) => R): Signal<R> {
    return computed(() => {
      const state = this.state();
      state?.version();
      return state ? get(state) : without;
    });
  }
}

function currentIn({ store, chosen }: State): string | null {
  const id = chosen();
  return id !== null && store.layer(id)?.access === 'open' ? id : null;
}

/** A note whose layer is shown. */
function seenIn(store: NoteStore, id: string): WjPdfNote | null {
  const note = store.note(id);
  return note && store.layer(note.layer)?.visible ? note : null;
}

function hasRoomForLayer(store: NoteStore): boolean {
  return store.hasRoom(0, { characters: 0, numbers: 0 }, 1);
}

function refusal(
  status: WjPdfNotesStatus,
  document: WjPdfNotesApplied['document'],
): WjPdfNotesApplied {
  return { status, document, layers: 0, notes: 0, skipped: 0 };
}
