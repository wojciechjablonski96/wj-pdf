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
  /** At the end of what was taken, also when the pointer has not moved. */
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
  let others = new AbortController();
  /** The next click is only the end of what the pointer did. */
  let isNoClick = false;
  let isDragged = false;

  const leave = () => {
    pressed = null;
    others.abort();
    frame.style.cursor = '';
  };
  const end = (isKept: boolean) => {
    if (!pressed) {
      return false;
    }
    leave();
    drop(isKept && isDragged);
    return isDragged;
  };
  const start = (event: PointerEvent) => {
    const { button, isPrimary, pointerId: id, clientX: x, clientY: y } = event;
    if (!isPrimary || button !== 0 || event.defaultPrevented) {
      return;
    }
    const [target] = event.composedPath();
    const corner = handles.get(target) ?? null;
    isDragged = false;
    // A handle is partly out of the note.
    isNoClick = !!corner;
    if (take(corner, event)) {
      pressed = { id, x, y };
      // Of the frame: a handle can go away while the note becomes smaller.
      frame.setPointerCapture(id);
      frame.style.cursor = (target as HTMLElement).style.cursor;
      others = new AbortController();
      // A second finger, anywhere.
      const { signal } = others;
      frame.ownerDocument.addEventListener('pointerdown', () => end(false), {
        capture: true,
        signal,
      });
    }
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.id) {
      return;
    }
    // A menu can swallow the end of the last press.
    if (!(event.buttons & 1)) {
      end(false);
      return;
    }
    isDragged ||= Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= STILL;
    isNoClick ||= isDragged;
    if (isDragged && !drag(event)) {
      leave();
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
    if (isNoClick) {
      event.preventDefault();
      isNoClick = false;
    }
  });
  return () => end(false);
}
