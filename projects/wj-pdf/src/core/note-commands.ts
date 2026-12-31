import type { IconName } from './icons';
import type { WjPdfStatus } from './loader';
import { colorsFor } from './note-colors';
import { NOTE_STYLE, startOf } from './note-style';
import type {
  WjPdfNoteButton,
  WjPdfNoteColor,
  WjPdfNoteColors,
  WjPdfNoteStyle,
  WjPdfNoteTool,
} from './note-types';
import { computed, signal, type Signal, type WritableSignal } from './signals';
import type { PlacedSignature } from './signatures';
import type { NoteTexts } from './texts';
import { undoKey } from './undo-keys';

/** What the buttons for the notes need of a viewer: only what every app can use too (D17). */
export interface NotesViewer {
  readonly status: Signal<WjPdfStatus>;
  readonly notes: {
    readonly tool: WritableSignal<WjPdfNoteTool | null>;
    readonly style: WritableSignal<WjPdfNoteStyle>;
    readonly colors: Signal<WjPdfNoteColors>;
    readonly canUndo: Signal<boolean>;
    readonly canRedo: Signal<boolean>;
    undo(): boolean;
    redo(): boolean;
    addPicture(
      file: Blob,
      options?: { readonly alt?: string; readonly width?: number },
    ): Promise<string | null>;
    goTo(id: string, options?: { readonly focus?: boolean }): boolean;
  };
}

type Name = 'thickness' | 'size' | 'opacity';

/** Something of a tool that the reader sets along a line. */
export interface NoteRange {
  readonly name: Name;
  /** The text that names it. */
  readonly text: 'noteThickness' | 'noteSize' | 'noteOpacity';
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** Narrower than what a note can have: these are the ones that a reader wants. */
const THICKNESS: NoteRange = {
  name: 'thickness',
  text: 'noteThickness',
  min: 1,
  max: 20,
  step: 1,
};
const SIZE: NoteRange = { name: 'size', text: 'noteSize', min: 6, max: 72, step: 1 };
const OPACITY: NoteRange = {
  name: 'opacity',
  text: 'noteOpacity',
  min: 0.1,
  max: 1,
  step: 0.05,
};

interface NoteButton {
  readonly icon: IconName;
  readonly text: 'highlightTool' | 'textTool' | 'drawingTool' | 'addPicture' | 'addSignature';
  readonly ranges: readonly NoteRange[];
}

const BUTTONS: Readonly<Record<WjPdfNoteButton, NoteButton>> = {
  highlight: { icon: 'highlight', text: 'highlightTool', ranges: [] },
  text: { icon: 'text', text: 'textTool', ranges: [SIZE] },
  drawing: { icon: 'drawing', text: 'drawingTool', ranges: [THICKNESS, OPACITY] },
  picture: { icon: 'picture', text: 'addPicture', ranges: [] },
  signature: { icon: 'signature', text: 'addSignature', ranges: [] },
};

const ALL = Object.keys(BUTTONS) as readonly WjPdfNoteButton[];

/** An app without types can give anything. */
function isButton(value: unknown): value is WjPdfNoteButton {
  return typeof value === 'string' && Object.hasOwn(BUTTONS, value);
}

type Said = 'undone' | 'redone' | 'pictureNotAdded' | 'signatureNotAdded';

/** The browser closes it with the same key, and only it. */
function hasOpenMenu(toolbar: EventTarget | null): boolean {
  return toolbar instanceof Element && toolbar.querySelector(':popover-open') !== null;
}

/** The rules of the buttons for the notes, without a framework. */
export class NoteCommands {
  /** Those that the app wants, in its order. */
  readonly buttons = computed(() => {
    const wanted = this.wanted();
    return Array.isArray(wanted) ? [...new Set(wanted.filter(isButton))] : ALL;
  });
  readonly isReady = computed(() => this.viewer().status() === 'ready');
  /** One without a button is in use for the app only. */
  readonly inUse = computed(() => {
    const tool = this.viewer().notes.tool();
    return tool && this.buttons().includes(tool) ? tool : null;
  });
  readonly canUndo = computed(() => this.viewer().notes.canUndo());
  readonly canRedo = computed(() => this.viewer().notes.canRedo());

  private readonly lastSaid = signal<{ text: Said; count: number } | null>(null);

  /** What to say to who does not see it. `count` tells two that are the same apart. */
  readonly said = this.lastSaid.asReadonly();

  private readonly look = computed(() => {
    const tool = this.inUse();
    return tool && startOf(tool, this.viewer().notes.style());
  });
  readonly color = computed(() => this.look()?.['color'] as string | undefined);
  /** As wide as what the app has set, or the line would show another value. */
  readonly ranges = computed((): readonly NoteRange[] => {
    const tool = this.inUse();
    return (tool ? BUTTONS[tool].ranges : []).map((range) => {
      const value = this.amount(range.name);
      return { ...range, min: Math.min(range.min, value), max: Math.max(range.max, value) };
    });
  });

  constructor(
    private readonly viewer: Signal<NotesViewer>,
    private readonly wanted: Signal<readonly WjPdfNoteButton[] | null>,
  ) {}

  icon(button: WjPdfNoteButton): IconName {
    return BUTTONS[button].icon;
  }

  /** The text that names it. */
  text(button: WjPdfNoteButton): NoteButton['text'] {
    return BUTTONS[button].text;
  }

  /** What the reader chooses the colour of the tool in use from. */
  colors(texts: NoteTexts): readonly WjPdfNoteColor[] {
    const tool = this.inUse();
    const color = this.color();
    return tool && color ? colorsFor(tool, color, this.viewer().notes.colors(), texts) : [];
  }

  /** Takes a tool, or puts it down. Whether it is now in use. */
  toggle(tool: WjPdfNoteTool): boolean {
    if (!this.isReady()) {
      return false;
    }
    const isTaken = this.inUse() !== tool;
    this.viewer().notes.tool.set(isTaken ? tool : null);
    return isTaken;
  }

  /** Adds the picture in this file, and gives it the focus: the keys move it. Whether it is there. */
  addPicture(file: Blob): Promise<boolean> {
    return this.put(file, 'pictureNotAdded');
  }

  /** The same, for a signature. */
  addSignature({ file, options }: PlacedSignature): Promise<boolean> {
    return this.put(file, 'signatureNotAdded', options);
  }

  private async put(
    file: Blob,
    failure: Said,
    options?: PlacedSignature['options'],
  ): Promise<boolean> {
    const { notes } = this.viewer();
    // Or the next press on the page would write, and not move the picture.
    notes.tool.set(null);
    const id = await (options ? notes.addPicture(file, options) : notes.addPicture(file));
    if (id === null) {
      this.tell(failure);
      return false;
    }
    // Unless the reader has gone on: a large file takes a while.
    if (notes.tool() === null) notes.goTo(id, { focus: true });
    return true;
  }

  /** Of the tool in use, which has it. */
  amount(name: Name): number {
    return this.look()?.[name] as number;
  }

  paint(color: string): void {
    this.set('color', color);
  }

  setRange(name: Name, value: number): void {
    this.set(name, value);
  }

  undo(): boolean {
    return this.say(this.viewer().notes.undo(), 'undone');
  }

  redo(): boolean {
    return this.say(this.viewer().notes.redo(), 'redone');
  }

  /** The same keys as over the pages, but not in a window of the toolbar, which is in front of them. */
  press(event: KeyboardEvent): void {
    if (event.target instanceof Element && event.target.closest('dialog.wj-pdf-signature')) {
      if (event.key === 'Escape') {
        // The browser closes the window. A dialog of the app around the toolbar must stay.
        event.stopPropagation();
      }
      return;
    }
    const key = undoKey(event);
    const isLeaving = event.key === 'Escape' && !event.isComposing && !event.defaultPrevented;
    if (key && this[key]()) {
      event.preventDefault();
    } else if (isLeaving && this.viewer().notes.tool() && !hasOpenMenu(event.currentTarget)) {
      this.viewer().notes.tool.set(null);
      // Or it would also close the dialog that the toolbar may be in.
      event.preventDefault();
      event.stopPropagation();
    }
  }

  private say(isDone: boolean, text: 'undone' | 'redone'): boolean {
    if (isDone) {
      this.tell(text);
    }
    return isDone;
  }

  private tell(text: Said): void {
    this.lastSaid.update((last) => ({ text, count: (last?.count ?? 0) + 1 }));
  }

  /** What the other tools begin with stays as it is. */
  private set(name: string, value: unknown): void {
    const tool = this.inUse();
    if (tool) {
      this.viewer().notes.style.update((style) => {
        const old: unknown = (style as WjPdfNoteStyle | null)?.[tool];
        return {
          ...NOTE_STYLE,
          ...style,
          [tool]: { ...NOTE_STYLE[tool], ...(old as object), [name]: value },
        };
      });
    }
  }
}
