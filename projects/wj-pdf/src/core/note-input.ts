import { isTool } from './note-tools';
import type { WjPdfNotePlace } from './note-types';
import type { NoteDeed, Notes, PickedNote } from './notes';
import type { NotesView } from './notes-view';
import { isOnFrame, isOnLink, isOnNoteBar } from './selection';
import { undoKey } from './undo-keys';

/** What the pointer and the keys of the reader need of the notes. */
export interface NoteInput {
  /** The pages with notes that are drawn, from 1. */
  readonly views: ReadonlyMap<number, NotesView>;
  readonly notes: {
    readonly placeAt: (x: number, y: number) => WjPdfNotePlace | null;
    readonly picked: () => PickedNote | null;
    readonly select: (id: string | null) => boolean;
    readonly undo: () => boolean;
    readonly redo: () => boolean;
    readonly say: (what: NoteDeed) => void;
    readonly tool: Notes['tool'];
  };
}

/**
 * Gives the focus to a note, and leaves the place that the reader has clicked in the text: Safari forgets
 * it, and then `Shift` with a click has nowhere to select from.
 */
function focusOn(view: NotesView): void {
  const selection = document.getSelection();
  const node = selection?.anchorNode;
  const offset = selection?.anchorOffset;
  view.focus();
  if (node && !selection.anchorNode) {
    selection.collapse(node, offset);
  }
}

/** Selects the note that the reader clicks, and undoes with the keys. Returns what stops it. */
export function followNotes(scroller: HTMLElement, { views, notes }: NoteInput): () => void {
  const stop = new AbortController();
  const { signal } = stop;

  const select = (id: string | null) => {
    notes.select(id);
    // Now: the next key may come before who watches the notes.
    views.forEach((view) => view.showFrame());
  };
  // A drag that selects what is written in the field can end on the page: the click is of neither.
  let isFromBar = false;
  const down = (event: PointerEvent) => {
    isFromBar = isOnNoteBar(event.composedPath()[0]);
  };
  const clicked = (event: MouseEvent) => {
    // In a shadow root, the `target` is only its host.
    const [target] = event.composedPath();
    const isOther = isFromBar || isOnLink(target) || isOnNoteBar(target);
    if (event.defaultPrevented || event.button !== 0 || isOther) {
      return;
    }
    const isFrame = isOnFrame(target);
    // A click that ends a selection of text is on no note. None ends on the frame.
    const isText = !isFrame && document.getSelection()?.isCollapsed === false;
    const isAny = views.size > 0 && !isText;
    const place = isAny ? notes.placeAt(event.clientX, event.clientY) : null;
    const view = place && views.get(place.page);
    const id = view ? view.noteAt(place.x, place.y) : null;
    // Between the lines of a drawing: a drag from there moves it.
    if (id === null && isFrame) {
      return;
    }
    select(id);
    if (view && id !== null) {
      focusOn(view);
    }
  };
  const clickedTwice = (event: MouseEvent) => {
    if (event.defaultPrevented || isFromBar || isOnNoteBar(event.composedPath()[0])) {
      return;
    }
    const id = notes.picked()?.note.id;
    const place = notes.placeAt(event.clientX, event.clientY);
    const view = place && views.get(place.page);
    // The first of the two clicks has selected it.
    if (view && id && view.noteAt(place.x, place.y) === id && view.write()) {
      event.preventDefault();
    }
  };
  const pressed = (event: KeyboardEvent) => {
    const isLeaving = event.key === 'Escape' && !event.isComposing && !event.defaultPrevented;
    if (isLeaving && notes.picked()) {
      event.preventDefault();
      select(null);
      return;
    }
    if (isLeaving && isTool(notes.tool())) {
      event.preventDefault();
      notes.tool.set(null);
      return;
    }
    const key = undoKey(event);
    // With nothing to undo, the key is of the browser and of the app.
    if (key && notes[key]()) {
      event.preventDefault();
      notes.say(key === 'undo' ? 'undone' : 'redone');
    }
  };

  // Before the app, which may stop it.
  scroller.addEventListener('pointerdown', down, { capture: true, signal });
  scroller.addEventListener('click', clicked, { signal });
  scroller.addEventListener('dblclick', clickedTwice, { signal });
  scroller.addEventListener('keydown', pressed, { signal });
  return () => stop.abort();
}
