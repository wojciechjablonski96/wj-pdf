import { isInside, windowOf } from './page-point';
import { isField } from './select-all';
import { isOnFrame, isOnLink, isOnNoteBar } from './selection';
import type { Signal } from './signals';
import type { Watch } from './watch';

/** What the main button of the mouse does on the pages: selects the text, or moves the document. */
export type WjPdfPointerTool = 'text' | 'hand';

/** On the scroller while the hand can move the document. */
export const HAND_CLASS = 'wj-pdf-hand';

/** On the scroller while the hand moves it. */
export const HOLDING_CLASS = 'wj-pdf-holding';

/** In pixels: a click of a hand that shakes is still a click. */
const SLACK = 4;

/** A press that may become a drag. */
interface Hold {
  readonly pointerId: number;
  /** Where the pointer was when the document last moved with it. */
  x: number;
  y: number;
  isDragging: boolean;
}

/** What the pointer still has to move, after the browser has moved to a place that it can show. */
function restOf(asked: number, done: number): number {
  const rest = asked - done;
  // More than a rounding is an edge of the document, where the hand slides.
  return Math.abs(rest) < 1 ? rest : 0;
}

/** Whether the hand can take the document where the pointer is pressed. */
function canHold(scroller: HTMLElement, event: PointerEvent): boolean {
  // In a shadow root, the `target` is only its host.
  const [target] = event.composedPath();
  return (
    event.isPrimary &&
    event.button === 0 &&
    // A finger scrolls by itself.
    event.pointerType !== 'touch' &&
    target instanceof Node &&
    scroller.contains(target) &&
    // Else on a scroll bar.
    isInside(windowOf(scroller), { x: event.clientX, y: event.clientY }) &&
    !isOnFrame(target) &&
    !isOnNoteBar(target) &&
    !isField(target)
  );
}

/**
 * Moves the document with the main button of the mouse, while `hand` gives something: another thing there
 * ends the drag. Returns what stops it.
 */
export function followHand(
  scroller: HTMLElement,
  hand: Signal<object | null>,
  watch: Watch,
): () => void {
  const stop = new AbortController();
  let hold: Hold | null = null;
  /** The browser makes a click of the end of a drag too. */
  let isClickOfDrag = false;

  const end = () => {
    const id = hold?.pointerId;
    hold = null;
    scroller.classList.remove(HOLDING_CLASS);
    if (id !== undefined && scroller.hasPointerCapture(id)) {
      scroller.releasePointerCapture(id);
    }
  };
  const down = (event: PointerEvent) => {
    // A finger during a drag ends it, but the click of that drag is still to come.
    if (!hold?.isDragging) {
      isClickOfDrag = false;
    }
    end();
    if (hand() && canHold(scroller, event)) {
      const { pointerId, clientX: x, clientY: y } = event;
      hold = { pointerId, x, y, isDragging: false };
    }
  };
  // No selection begins, and no link is dragged away. The focus goes where it would have gone.
  const pressed = (event: MouseEvent) => {
    if (hold) {
      event.preventDefault();
      const [target] = event.composedPath();
      const link = isOnLink(target) && (target as Element).closest('a');
      (link || scroller).focus({ preventScroll: true });
    }
  };
  const drag = (held: Hold, { clientX, clientY }: PointerEvent) => {
    const [x, y] = [held.x - clientX, held.y - clientY];
    const { scrollLeft, scrollTop } = scroller;
    scroller.scrollBy({ left: x, top: y, behavior: 'instant' });
    held.x = clientX + restOf(x, scroller.scrollLeft - scrollLeft);
    held.y = clientY + restOf(y, scroller.scrollTop - scrollTop);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== hold?.pointerId) {
      return;
    }
    // A menu can swallow the end of a drag.
    if (!(event.buttons & 1)) {
      end();
      return;
    }
    if (!hold.isDragging) {
      if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) < SLACK) {
        return;
      }
      hold.isDragging = true;
      isClickOfDrag = true;
      scroller.setPointerCapture(hold.pointerId);
      scroller.classList.add(HOLDING_CLASS);
    }
    drag(hold, event);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== hold?.pointerId) {
      return;
    }
    if (!hold.isDragging) {
      // As any click in a page does. Before the click: a note under it can be selected.
      document.getSelection()?.removeAllRanges();
    }
    end();
  };
  const cancelled = (event: PointerEvent) => {
    if (event.pointerId === hold?.pointerId) {
      end();
    }
  };
  const lost = (event: PointerEvent) => {
    // What is under a pen may lose it to the scroller, when the drag begins.
    if (event.composedPath()[0] === scroller) {
      cancelled(event);
    }
  };
  const clicked = (event: MouseEvent) => {
    // One of the keyboard, or of the app, has no count.
    if (isClickOfDrag && event.detail > 0) {
      isClickOfDrag = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  // Before the app, which may stop them.
  const first = { capture: true, signal: stop.signal };
  document.addEventListener('pointerdown', down, first);
  document.addEventListener('pointermove', move, first);
  document.addEventListener('pointerup', up, first);
  document.addEventListener('pointercancel', cancelled, first);
  document.addEventListener('lostpointercapture', lost, first);
  scroller.addEventListener('mousedown', pressed, first);
  scroller.addEventListener('click', clicked, first);
  const stopWatch = watch(hand, (held) => {
    end();
    scroller.classList.toggle(HAND_CLASS, !!held);
  });
  return () => {
    stopWatch();
    stop.abort();
    end();
    scroller.classList.remove(HAND_CLASS);
  };
}
