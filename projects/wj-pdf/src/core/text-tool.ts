import { NoteField } from './note-field';
import { LINE_HEIGHT, rightOf } from './note-shapes';
import { startOf } from './note-style';
import type { ToolOptions } from './note-tools';
import { rounded, windowOf } from './page-point';
import type { WjPdfRotation } from './rotation';
import { isOnFrame, isOnNoteBar } from './selection';
import { NOTE_FIELD_CLASS } from './tab-order';
import { authorOf, showCurrentLayer } from './tool-notes';

/** On the scroller while the reader can write: the pointer does not find the text and the links. */
const WRITING_CLASS = 'wj-pdf-writing';

/** A text that the reader is writing. */
interface Writing {
  readonly field: NoteField;
  /** From 1. */
  readonly page: number;
  /** Of the notes: a text does not go over others than those that it began on. */
  readonly origin: object | null;
  readonly look: {
    readonly color: string;
    readonly size: number;
    readonly rotation: WjPdfRotation;
  };
}

/** A text that is written, and whose note may not be painted yet. */
interface Written {
  readonly page: number;
  readonly id: string;
  /** The reader goes on from the note, with the keys. */
  readonly isWanted: boolean;
}

/** The page of which the reader sees the most, and the middle of what they see. */
function middleOf({ scroller, hosts }: ToolOptions) {
  const seen = windowOf(scroller);
  let best: { host: HTMLElement; index: number; x: number; y: number } | null = null;
  let most = 0;
  for (const [host, index] of hosts) {
    const box = host.getBoundingClientRect();
    const [left, right] = [Math.max(box.left, seen.left), Math.min(box.right, seen.right)];
    const [top, bottom] = [Math.max(box.top, seen.top), Math.min(box.bottom, seen.bottom)];
    const area = Math.max(0, right - left) * Math.max(0, bottom - top);
    if (area > most) {
      most = area;
      best = { host, index, x: (left + right) / 2, y: (top + bottom) / 2 };
    }
  }
  return best;
}

/** Writes a text where the reader clicks, on the pages. */
export function startText(options: ToolOptions, isByKey: boolean): () => void {
  const { scroller, hosts, notes, views, drawn, left, watch } = options;
  const stop = new AbortController();
  let writing: Writing | null = null;
  /** The texts whose notes are not on the page yet. */
  const waiting = new Map<NoteField, Written>();

  const forget = (isDone: (one: Written) => boolean) => {
    for (const [field, one] of waiting) {
      if (isDone(one)) {
        field.remove();
        waiting.delete(field);
      }
    }
  };
  const keep = ({ field, page, look }: Writing, isEscape: boolean) => {
    const { text } = field;
    const id = notes.addAll([
      { kind: 'text', page, text, ...look, ...field.place(), ...authorOf(notes) },
    ])?.[0];
    if (id === undefined) {
      field.remove();
      notes.say('notWritten');
      return;
    }
    showCurrentLayer(notes);
    field.freeze();
    waiting.set(field, { page, id, isWanted: isEscape });
    if (isEscape) notes.select(id);
    notes.say('written');
  };
  const end = (isEscape: boolean) => {
    if (!writing) {
      return;
    }
    const mine = writing;
    writing = null;
    // Before the field goes: the browser would give the focus to the `body`.
    if (isEscape || mine.field.isFocused) scroller.focus({ preventScroll: true });
    if (mine.field.text && notes.origin() === mine.origin) {
      keep(mine, isEscape);
    } else {
      mine.field.remove();
    }
  };
  const open = (host: HTMLElement, index: number, x: number, y: number) => {
    const page = options.pageOf(index);
    const rotation = options.turnOf(index);
    const place = options.placeOn(index, host.getBoundingClientRect(), [x, y]);
    const sheet = host.querySelector<HTMLElement>('.wj-pdf-sheet');
    if (!page || rotation === null || !place || !sheet) {
      return;
    }
    const look = { ...startOf('text', notes.style()), rotation } as Writing['look'];
    // The middle of the first line comes where the reader has clicked.
    const [right, up] = rightOf(rotation);
    const half = (look.size * LINE_HEIGHT) / 2;
    const from = { x: rounded(place.x - up * half), y: rounded(place.y + right * half) };
    notes.select(null);
    const name = options.kindName('text');
    const field = new NoteField(sheet, page, { ...look, ...from, text: '' }, name, end);
    writing = { field, page: index + 1, origin: notes.origin(), look };
  };

  /** Whether the last press began in a field, or in the bar of a note. */
  let isFromField = false;
  /** Whether the last press ends a text: its click begins no other one. */
  let isEnd = false;
  const down = (event: PointerEvent) => {
    isFromField = isOnNoteBar(event.composedPath()[0]);
    // The field may be that of a text that is open again.
    const { activeElement } = scroller.getRootNode() as Document | ShadowRoot;
    isEnd = writing ? !!writing.field.text : !!activeElement?.closest(`.${NOTE_FIELD_CLASS}`);
  };
  const clicked = (event: MouseEvent) => {
    // In a shadow root, the `target` is only its host.
    const [target] = event.composedPath();
    const isOther = isFromField || isOnFrame(target) || isOnNoteBar(target);
    // A click of the keyboard is for what has the focus.
    if (isOther || event.defaultPrevented || !event.detail) {
      return;
    }
    const found = [...hosts].find(([host]) => target instanceof Node && host.contains(target));
    if (!found) {
      return;
    }
    const [host, index] = found;
    const { clientX: x, clientY: y } = event;
    const place = options.placeOn(index, host.getBoundingClientRect(), [x, y]);
    const id = place && views.get(index + 1)?.noteAt(place.x, place.y);
    // The click selects a text that is there. The other notes can have words over them.
    if (id && notes.notes().some((note) => note.id === id && note.kind === 'text')) {
      return;
    }
    event.preventDefault();
    if (isEnd) {
      notes.select(null);
    } else {
      open(host, index, x, y);
    }
  };
  const showed = (page: number) => {
    const isWanted = [...waiting.values()].some((one) => one.page === page && one.isWanted);
    forget((one) => one.page === page);
    // The reader may be somewhere else by now.
    const { activeElement } = scroller.getRootNode() as Document | ShadowRoot;
    if (isWanted && activeElement === scroller) views.get(page)?.focus();
  };
  // What is written on a page that goes away is not lost.
  const gone = (page: number) => {
    if (writing?.page === page) end(false);
    forget((one) => one.page === page);
  };
  const stopOrigin = watch(notes.origin, () => {
    if (writing && notes.origin() !== writing.origin) end(false);
  });
  // One that is undone at once is never painted.
  const stopNotes = watch(notes.notes, (all) => {
    forget(({ id }) => !all.some((note) => note.id === id));
  });

  const first = { capture: true, signal: stop.signal };
  document.addEventListener('pointerdown', down, first);
  scroller.addEventListener('click', clicked, first);
  drawn.add(showed);
  left.add(gone);
  scroller.classList.add(WRITING_CLASS);
  const middle = isByKey ? middleOf(options) : null;
  if (middle) {
    open(middle.host, middle.index, middle.x, middle.y);
  }
  return () => {
    stop.abort();
    end(false);
    stopOrigin();
    stopNotes();
    forget(() => true);
    drawn.delete(showed);
    left.delete(gone);
    scroller.classList.remove(WRITING_CLASS);
  };
}
