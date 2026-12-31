import type { WjPdfNote, WjPdfNoteLayer } from './note-types';
import type { WjPdfNotes } from './notes';
import { computed, linkedSignal, signal, type Signal } from './signals';
import type { WjPdfTexts } from './texts';
import { undoKey } from './undo-keys';

/** How many notes there are in the panel at first, and how many more each time: each is some elements. */
const MANY = 500;

/** The part of the viewer that the panel works with. */
export interface NotesPanelViewer {
  readonly notes: Pick<
    WjPdfNotes,
    | 'addLayer'
    | 'canRedo'
    | 'canUndo'
    | 'change'
    | 'changeLayer'
    | 'currentLayer'
    | 'layers'
    | 'moveLayer'
    | 'notes'
    | 'redo'
    | 'remove'
    | 'removeLayer'
    | 'selected'
    | 'setCurrentLayer'
    | 'undo'
  >;
  readonly pageCount: Signal<number>;
}

export interface LayerRow {
  readonly layer: WjPdfNoteLayer;
  /** How many notes it has. */
  readonly count: number;
  /** The reader writes in it. */
  readonly isCurrent: boolean;
  readonly isFirst: boolean;
  readonly isLast: boolean;
}

export interface NoteRow {
  readonly note: WjPdfNote;
  /** The reader may change it. */
  readonly isOpen: boolean;
  readonly isSelected: boolean;
}

export interface NotesOfPage {
  /** From 1. */
  readonly page: number;
  readonly rows: readonly NoteRow[];
}

/** What the reader writes in the panel: the name of a layer, or the comment of a note. */
export interface Writing {
  readonly kind: 'comment' | 'name';
  /** Of the layer, or of the note. */
  readonly id: string;
}

type Said = 'layerDeleted' | 'moved' | 'noteDeleted' | 'redone' | 'undone';

const MOVES = { up: 1, down: -1 } as const;

/** The rules of the panel of the notes, without a framework. */
export class NotesPanel {
  private readonly notes = computed(() => this.viewer().notes);
  private readonly lastWriting = signal<Writing | null>(null);
  private readonly lastSaid = signal<{ text: Said; count: number } | null>(null);

  readonly isReady = computed(() => this.viewer().pageCount() > 0);
  /** What to say to who does not see it. `count` tells two that are the same apart. */
  readonly said = this.lastSaid.asReadonly();

  /** From the highest, as they are over the page. */
  readonly layers = computed((): readonly LayerRow[] => {
    const layers = this.notes().layers();
    const current = this.notes().currentLayer();
    const counts = new Map<string, number>();
    for (const { layer } of this.notes().notes()) {
      counts.set(layer, (counts.get(layer) ?? 0) + 1);
    }
    return layers
      .map((layer, index) => ({
        layer,
        count: counts.get(layer.id) ?? 0,
        isCurrent: layer.id === current,
        isFirst: index === layers.length - 1,
        isLast: index === 0,
      }))
      .reverse();
  });

  /** Those that the reader sees on the pages, from the first page. */
  private readonly seen = computed(() => {
    const layers = this.notes().layers();
    const visible = new Set(layers.filter((layer) => layer.visible).map(({ id }) => id));
    return this.notes()
      .notes()
      .filter(({ layer }) => visible.has(layer))
      .sort((a, b) => a.page - b.page);
  });
  /** Where the last of the notes that have to be there is. */
  private readonly neededAt = computed(() => {
    const writing = this.lastWriting();
    const needed = [this.notes().selected(), writing?.kind === 'comment' ? writing.id : null];
    return Math.max(...needed.map((id) => this.placeOf(id)));
  });
  /**
   * The selected note is always there, and the one whose comment the reader writes. What was there once
   * stays: the reader may be on it.
   */
  private readonly room = linkedSignal<{ at: number; isEmpty: boolean }, number>({
    source: () => ({ at: this.neededAt(), isEmpty: this.seen().length === 0 }),
    computation: ({ at, isEmpty }, before) => {
      const wanted = Math.ceil((at + 1) / MANY) * MANY;
      return Math.max(MANY, wanted, isEmpty ? 0 : (before?.value ?? 0));
    },
  });
  readonly hasMore = computed(() => this.seen().length > this.room());

  readonly pages = computed((): readonly NotesOfPage[] => {
    const open = new Set(this.openLayers().map(({ id }) => id));
    const selected = this.notes().selected();
    const pages: { page: number; rows: NoteRow[] }[] = [];
    for (const note of this.seen().slice(0, this.room())) {
      if (pages.at(-1)?.page !== note.page) {
        pages.push({ page: note.page, rows: [] });
      }
      const isOpen = open.has(note.layer);
      pages.at(-1)!.rows.push({ note, isOpen, isSelected: note.id === selected });
    }
    return pages;
  });

  /** Those where the reader may write, and see it, from the highest. */
  private readonly openLayers = computed(() =>
    this.layers()
      .map(({ layer }) => layer)
      .filter(({ access, visible }) => access === 'open' && visible),
  );

  readonly writing = this.lastWriting.asReadonly();
  /** What the app has where the reader writes. `null` when nobody can write there. */
  readonly written = computed((): string | null => {
    const writing = this.writing();
    if (!writing) return null;
    const { kind, id } = writing;
    if (kind === 'name') return this.openLayer(id)?.name ?? null;
    const note = this.openNote(id);
    return note && (note.comment ?? '');
  });

  constructor(private readonly viewer: Signal<NotesPanelViewer>) {}

  write(kind: Writing['kind'], id: string): void {
    this.lastWriting.set({ kind, id });
  }

  isWriting(kind: Writing['kind'], id: string): boolean {
    const writing = this.writing();
    return writing?.kind === kind && writing.id === id;
  }

  /** With `null` everything stays as it is. The reader may already be writing something else. */
  endWriting(writing: Writing, text: string | null): void {
    this.lastWriting.update((now) => (now === writing ? null : now));
    if (text === null) return;
    if (writing.kind === 'name') {
      this.rename(writing.id, text);
    } else {
      this.comment(writing.id, text);
    }
  }

  showMore(): void {
    this.room.update((room) => room + MANY);
  }

  noteOf(id: string | null): WjPdfNote | null {
    return this.seen().find((note) => note.id === id) ?? null;
  }

  /** The reader may change it. */
  isOpen(note: string | null): boolean {
    return note !== null && this.openNote(note) !== null;
  }

  rowOf(id: string | null): LayerRow | null {
    return this.layers().find(({ layer }) => layer.id === id) ?? null;
  }

  /** Where a note can go. */
  targetsOf(note: WjPdfNote | null): readonly WjPdfNoteLayer[] {
    return note ? this.openLayers().filter(({ id }) => id !== note.layer) : [];
  }

  /** The reader writes in it from now on. Its `id`. */
  add(name: string): string | null {
    const names = new Set(
      this.notes()
        .layers()
        .map((layer) => layer.name),
    );
    let free = name;
    for (let number = 2; names.has(free); number++) {
      free = `${name} ${number}`;
    }
    const id = this.notes().addLayer({ name: free });
    if (id !== null) this.notes().setCurrentLayer(id);
    return id;
  }

  choose({ id }: WjPdfNoteLayer): void {
    this.notes().setCurrentLayer(id);
  }

  toggleShown({ id, visible }: WjPdfNoteLayer): void {
    this.notes().changeLayer(id, { visible: !visible });
  }

  toggleLocked({ id, access }: WjPdfNoteLayer): void {
    if (access !== 'fixed') {
      this.notes().changeLayer(id, { access: access === 'open' ? 'locked' : 'open' });
    }
  }

  /** With an empty name it keeps the one it has. */
  rename(id: string, name: string): void {
    const layer = this.openLayer(id);
    const wanted = name.trim();
    if (layer && wanted && wanted !== layer.name) {
      this.notes().changeLayer(id, { name: wanted });
    }
  }

  moveLayer(id: string, way: keyof typeof MOVES): void {
    const index = this.notes()
      .layers()
      .findIndex((layer) => layer.id === id);
    const to = index + MOVES[way];
    const isThere = to >= 0 && to < this.notes().layers().length;
    if (this.openLayer(id) && isThere && this.notes().moveLayer(id, to)) this.say('moved');
  }

  removeLayer(id: string): void {
    if (this.openLayer(id) && this.notes().removeLayer(id)) this.say('layerDeleted');
  }

  /** Also of a note whose layer has just been hidden: what the reader wrote is not lost. */
  comment(id: string, words: string): void {
    const note = this.notes()
      .notes()
      .find((one) => one.id === id);
    const comment = words.trim() ? words : undefined;
    if (note && this.openLayer(note.layer) && comment !== note.comment) {
      this.notes().change(id, { comment });
    }
  }

  moveNote(id: string, layer: string): void {
    const isOpen = this.openNote(id) && this.openLayer(layer);
    if (isOpen && this.notes().change(id, { layer })) this.say('moved');
  }

  removeNote(id: string): void {
    if (this.openNote(id) && this.notes().remove(id)) this.say('noteDeleted');
  }

  /** The keys of the undo, as over the pages. */
  press(event: KeyboardEvent): void {
    const way = undoKey(event);
    if (way && this.notes()[way]()) {
      event.preventDefault();
      this.say(way === 'undo' ? 'undone' : 'redone');
    }
  }

  /** What to write for `said`. Two that are the same must still be two texts, or the second is not said. */
  spoken(texts: WjPdfTexts): string {
    const said = this.said();
    return said ? texts[said.text] + (said.count % 2 ? '' : '\u00a0') : '';
  }

  /** Among those that the reader sees, or -1. */
  private placeOf(note: string | null): number {
    return note === null ? -1 : this.seen().findIndex(({ id }) => id === note);
  }

  /** The app may have closed it, or taken it away, since the reader saw it. */
  private openLayer(id: string): WjPdfNoteLayer | undefined {
    return this.notes()
      .layers()
      .find((layer) => layer.id === id && layer.access === 'open');
  }

  private openNote(id: string): WjPdfNote | null {
    const note = this.noteOf(id);
    return note && this.openLayer(note.layer) ? note : null;
  }

  private say(text: Said): void {
    this.lastSaid.update((last) => ({ text, count: (last?.count ?? 0) + 1 }));
  }
}
