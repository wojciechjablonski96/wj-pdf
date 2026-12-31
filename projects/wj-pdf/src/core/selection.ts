import type { PageRange } from './layout';
import { LINKS_CLASS } from './links';
import { isAllSelected, isField, isSelectAllKey, selectAll } from './select-all';
import {
  NO_PAGES,
  pagesToKeep,
  selectedText,
  type PageHosts,
  type SelectedText,
} from './selected-pages';
import { FRAME_CLASS, NOTE_BAR_CLASS, NOTE_FIELD_CLASS } from './tab-order';
import { followWayOut, isOnText } from './way-out';

/** On the scroller during a drag: the browser finds only the text to select, and never a blank. */
export const SELECTING_CLASS = 'wj-pdf-selecting';

/** On the scroller from a press that is not on a link: the links let the pointer find the text. */
export const DRAGGING_CLASS = 'wj-pdf-dragging';

export interface SelectionOptions {
  readonly hosts: PageHosts;
  /** Of the document, or 0 without one. */
  readonly pageCount: () => number;
  /** The pages that must stay mounted, at each change of the selection. */
  readonly changed: (pages: PageRange) => void;
  /** A copy was made without the text of this many pages. */
  readonly missing: (count: number) => void;
  /** Whether a drag of this pointer selects. */
  readonly canDrag: (event: PointerEvent) => boolean;
  /** In the event of a copy of the whole document, which has the text of the mounted pages. */
  readonly allCopied: (first: SelectedText) => void;
}

export function isOnLink(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`.${LINKS_CLASS}`);
}

/** Of the selected note, when it can move: a press there is of the note. */
export function isOnFrame(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`.${FRAME_CLASS}`);
}

/** The buttons of the selected note, the field of its comment, and that of a text on the page. */
export function isOnNoteBar(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`.${NOTE_BAR_CLASS}, .${NOTE_FIELD_CLASS}`);
}

/**
 * Without the class, the browser selects up to the end of the page over each blank, and back at the
 * next line: the selection flashes.
 */
function followDrag(
  scroller: HTMLElement,
  canDrag: (event: PointerEvent) => boolean,
  signal: AbortSignal,
): void {
  let isDown = false;
  let isOverText = false;

  const end = () => {
    isDown = false;
    isOverText = false;
    scroller.classList.remove(SELECTING_CLASS, DRAGGING_CLASS);
  };
  // A drag that starts from a blank needs one to select from, until it has some text.
  const update = () => {
    if (isDown && isOverText && !document.getSelection()?.isCollapsed) {
      scroller.classList.add(SELECTING_CLASS);
    }
  };
  const start = (event: PointerEvent) => {
    const { button, isPrimary } = event;
    // In a shadow root, the `target` is only its host.
    const [target] = event.composedPath();
    // A menu can swallow the end of the last one.
    end();
    isDown =
      canDrag(event) &&
      isPrimary &&
      button === 0 &&
      target instanceof Node &&
      scroller.contains(target) &&
      !isOnFrame(target) &&
      !isOnNoteBar(target);
    // Not on a link: the browser would find no link to click at the end.
    if (isDown && !isOnLink(target)) {
      scroller.classList.add(DRAGGING_CLASS);
    }
    if (isDown && isOnText(target)) {
      scroller.classList.add(SELECTING_CLASS);
    }
  };
  const over = ({ target }: PointerEvent) => {
    isOverText = isOnText(target);
    update();
  };

  // Before the app, which may stop them.
  const first = { capture: true, signal };
  document.addEventListener('pointerdown', start, first);
  document.addEventListener('pointerup', end, first);
  document.addEventListener('pointercancel', end, first);
  document.addEventListener('selectionchange', update, { signal });
  scroller.addEventListener('pointerover', over, { signal });
  window.addEventListener('blur', end, { signal });
  signal.addEventListener('abort', end);
}

/** Follows the selection of the browser in a viewer, and writes the copied text. Returns what stops it. */
export function followSelection(scroller: HTMLElement, options: SelectionOptions): () => void {
  const { hosts, pageCount, changed, missing, canDrag, allCopied } = options;
  const stop = new AbortController();
  const { signal } = stop;

  const copied = (event: ClipboardEvent) => {
    const selection = document.getSelection();
    const isInside =
      !!selection &&
      scroller.contains(selection.anchorNode) &&
      scroller.contains(selection.focusNode);
    // In a field, the copy is of what is written there.
    const isOther = event.defaultPrevented || isField(event.composedPath()[0]);
    if (isOther || !event.clipboardData || !isInside) {
      return;
    }
    const isAll = isAllSelected(selection, scroller) && pageCount() > 0;
    const copy = selectedText(selection, hosts, isAll ? { first: 0, end: pageCount() } : undefined);
    // An empty copy would clear the clipboard.
    if (copy.text) {
      event.clipboardData.setData('text/plain', copy.text);
      event.preventDefault();
    }
    if (isAll) {
      allCopied(copy);
    } else if (copy.text && copy.missing) {
      missing(copy.missing);
    }
  };

  const moved = () => {
    const selection = document.getSelection();
    // The ends of the whole document are in no page: none has to stay.
    changed(isAllSelected(selection, scroller) ? NO_PAGES : pagesToKeep(selection, hosts));
  };
  const pressed = (event: KeyboardEvent) => {
    if (pageCount() > 0 && isSelectAllKey(event)) {
      event.preventDefault();
      selectAll(scroller);
    }
  };

  scroller.addEventListener('copy', copied, { signal });
  scroller.addEventListener('keydown', pressed, { signal });
  document.addEventListener('selectionchange', moved, { signal });
  followDrag(scroller, canDrag, signal);
  followWayOut(() => scroller.classList.contains(SELECTING_CLASS), signal);
  return () => stop.abort();
}

/** Removes the selection of the browser if it has an end in the viewer. */
export function dropSelection(scroller: HTMLElement): void {
  const selection = document.getSelection();
  if (
    selection &&
    (scroller.contains(selection.anchorNode) || scroller.contains(selection.focusNode))
  ) {
    selection.removeAllRanges();
  }
}
