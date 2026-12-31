/** A corner of the frame of a note, in the sheet. */
export interface Corner {
  readonly isRight: boolean;
  readonly isBottom: boolean;
}

export interface GripActions {
  /** Whether the note can be taken now: by a corner to size it, or `null` to move it. */
  readonly take: (corner: Corner | null, event: PointerEvent) => boolean;
  /** `false` when it was let go meanwhile, as by a change of the note from outside. */
  readonly drag: (event: PointerEvent) => boolean;
  /** After each `take()`, also when the pointer has not moved. */
  readonly drop: (isKept: boolean) => void;
}

/** In pixels of the screen: until then it is a click, whose hand is not still. */
const STILL = 4;

/**
 * Lets the reader drag a frame with the pointer, or one of its handles. A press is only a press until it
 * moves. Returns what throws away the drag that is on, if there is one: `true` when there was.
 */
export function followGrip(
  frame: HTMLElement,
  handles: ReadonlyMap<EventTarget, Corner>,
  { take, drag, drop }: GripActions,
): () => boolean {
  let pressed: { readonly id: number; readonly x: number; readonly y: number } | null = null;
  let isDragged = false;

  const end = (isKept: boolean) => {
    if (!pressed) {
      return false;
    }
    pressed = null;
    drop(isKept && isDragged);
    return isDragged;
  };
  const start = (event: PointerEvent) => {
    const { button, isPrimary, pointerId: id, clientX: x, clientY: y } = event;
    // Also for a second finger, or another button.
    end(false);
    if (!isPrimary || button !== 0 || event.defaultPrevented) {
      return;
    }
    isDragged = false;
    const [target] = event.composedPath();
    if (take(handles.get(target) ?? null, event)) {
      pressed = { id, x, y };
      // Of the handle, which keeps its arrow.
      (target as Element).setPointerCapture(id);
    }
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.id) {
      return;
    }
    isDragged ||= Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= STILL;
    if (isDragged && !drag(event)) {
      pressed = null;
    }
  };
  const isPressed = ({ pointerId }: PointerEvent) => pointerId === pressed?.id;

  frame.addEventListener('pointerdown', start);
  frame.addEventListener('pointermove', move);
  frame.addEventListener('pointerup', (event) => isPressed(event) && end(true));
  frame.addEventListener('pointercancel', (event) => isPressed(event) && end(false));
  // Something else has taken the pointer. After `pointerup` there is nothing left to end.
  frame.addEventListener('lostpointercapture', (event) => isPressed(event) && end(false));
  frame.addEventListener('mousedown', (event) => {
    // No text is selected from here.
    event.preventDefault();
    frame.focus({ preventScroll: true });
  });
  frame.addEventListener('click', (event) => {
    // The end of a drag is no click on what is there. A handle is partly out of the note.
    if (isDragged || handles.has(event.composedPath()[0])) {
      event.preventDefault();
      isDragged = false;
    }
  });
  return () => end(false);
}
