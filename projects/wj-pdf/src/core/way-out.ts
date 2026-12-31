import { TEXT_CLASS } from './selected-pages';

interface Point {
  readonly x: number;
  readonly y: number;
}

/** In pixels: between the points where the text is looked for, on the way of the pointer. */
const STEP = 4;
/** On a very long way the points are further apart. */
const MAX_STEPS = 250;
/** In pixels: how near the edge of the text is found. */
const NEAR = 0.5;

export function isOnText(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`.${TEXT_CLASS} > span`);
}

const isTextAt = ({ x, y }: Point) => isOnText(document.elementFromPoint(x, y));

/** Where the pointer was last on the text, on its way from there to a blank. */
function lastOnText(from: Point, to: Point): Point | null {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const at = (part: number): Point => ({
    x: from.x + (to.x - from.x) * part,
    y: from.y + (to.y - from.y) * part,
  });
  const steps = Math.min(Math.ceil(length / STEP), MAX_STEPS);
  let step = steps - 1;
  while (step >= 0 && !isTextAt(at(step / steps))) {
    step--;
  }
  if (step < 0) {
    return null;
  }
  let [text, blank] = [step / steps, (step + 1) / steps];
  while ((blank - text) * length > NEAR) {
    const middle = (text + blank) / 2;
    if (isTextAt(at(middle))) {
      text = middle;
    } else {
      blank = middle;
    }
  }
  return at(text);
}

/** The place between two letters. Safari has had only the second way for long. */
function caretAt({ x, y }: Point): readonly [node: Node, offset: number] | null {
  if ('caretPositionFromPoint' in document) {
    const caret = document.caretPositionFromPoint(x, y);
    return caret && [caret.offsetNode, caret.offset];
  }
  const range = (document as Document).caretRangeFromPoint(x, y);
  return range && [range.startContainer, range.startOffset];
}

/**
 * During a drag the browser selects nothing over a blank: a fast pointer would leave out the letters
 * between its last place on the text and the edge. Here they are selected, as when it goes slowly.
 * Not in a shadow root, where the browsers do not agree on the selection.
 */
export function followWayOut(isSelecting: () => boolean, signal: AbortSignal): void {
  let last: Point | null = null;
  let isNew = false;
  let isLonger = false;
  let isByLetter = false;

  const placeOf = (event: PointerEvent): Point | null =>
    isOnText(event.target) ? { x: event.clientX, y: event.clientY } : null;
  const pressed = (event: PointerEvent) => {
    last = placeOf(event);
    isNew = true;
    isLonger = event.shiftKey;
  };
  const moved = (event: PointerEvent) => {
    const selection = document.getSelection();
    if (!event.isPrimary || event.pointerType === 'touch' || !selection) {
      return;
    }
    // A menu can swallow the end of a drag.
    if (!(event.buttons & 1)) {
      last = null;
      return;
    }
    if (isNew) {
      isNew = false;
      // Else a double click has selected a word, or the reader drags what was selected before.
      isByLetter = selection.isCollapsed || isLonger;
      // With the first move the browser looks whether what was pressed is selected, to drag it away:
      // here it must not be yet. The second move finds the way from the press.
      last = placeOf(event) ?? last;
      return;
    }
    const from = last;
    last = placeOf(event);
    if (last || !from || !isByLetter || !isSelecting() || !selection.anchorNode) {
      return;
    }
    const edge = lastOnText(from, { x: event.clientX, y: event.clientY });
    const caret = edge && caretAt(edge);
    if (caret && isOnText(caret[0].parentElement)) {
      selection.extend(...caret);
    }
  };

  // Before the app, which may stop them.
  const first = { capture: true, signal };
  document.addEventListener('pointerdown', pressed, first);
  document.addEventListener('pointermove', moved, first);
}
