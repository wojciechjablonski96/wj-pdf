import type { IconName } from './icons';
import type { WjPdfStatus } from './loader';
import { colorsFor } from './note-colors';
import { NOTE_STYLE, startOf } from './note-style';
import { isTool } from './note-tools';
import type { WjPdfNoteColor, WjPdfNoteColors, WjPdfNoteStyle, WjPdfNoteTool } from './note-types';
import { computed, signal, type Signal, type WritableSignal } from './signals';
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

interface ToolButton {
  readonly icon: IconName;
  readonly text: 'highlightTool' | 'textTool' | 'drawingTool';
  readonly ranges: readonly NoteRange[];
}

const BUTTONS: Readonly<Record<WjPdfNoteTool, ToolButton>> = {
  highlight: { icon: 'highlight', text: 'highlightTool', ranges: [] },
  text: { icon: 'text', text: 'textTool', ranges: [SIZE] },
  drawing: { icon: 'drawing', text: 'drawingTool', ranges: [THICKNESS, OPACITY] },
};

const ALL = Object.keys(BUTTONS) as readonly WjPdfNoteTool[];

/** The browser closes it with the same key, and only it. */
function hasOpenMenu(toolbar: EventTarget | null): boolean {
  return toolbar instanceof Element && toolbar.querySelector(':popover-open') !== null;
}

/** The rules of the buttons for the notes, without a framework. */
export class NoteCommands {
  /** Those that the app wants, in its order. */
  readonly tools = computed(() => {
    const wanted = this.wanted();
    return Array.isArray(wanted) ? [...new Set(wanted.filter(isTool))] : ALL;
  });
  readonly isReady = computed(() => this.viewer().status() === 'ready');
  /** One without a button is in use for the app only. */
  readonly inUse = computed(() => {
    const tool = this.viewer().notes.tool();
    return tool && this.tools().includes(tool) ? tool : null;
  });
  readonly canUndo = computed(() => this.viewer().notes.canUndo());
  readonly canRedo = computed(() => this.viewer().notes.canRedo());

  private readonly lastSaid = signal<{ text: 'undone' | 'redone'; count: number } | null>(null);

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
    private readonly wanted: Signal<readonly WjPdfNoteTool[] | null>,
  ) {}

  icon(tool: WjPdfNoteTool): IconName {
    return BUTTONS[tool].icon;
  }

  /** The text that names its button. */
  text(tool: WjPdfNoteTool): ToolButton['text'] {
    return BUTTONS[tool].text;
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

  /** The same keys as over the pages. */
  press(event: KeyboardEvent): void {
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
      this.lastSaid.update((last) => ({ text, count: (last?.count ?? 0) + 1 }));
    }
    return isDone;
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
