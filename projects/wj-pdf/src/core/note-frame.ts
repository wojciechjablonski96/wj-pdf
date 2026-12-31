import type { NoteBox } from './note-shapes';
import { FRAME_CLASS } from './tab-order';

/** The keys that move a note: to the right and up, for the reader. */
const ARROWS: Readonly<Record<string, readonly [right: number, up: number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** In points, with `Shift`. */
const FAR = 10;

export interface FrameActions {
  /** Whether the note can move. By this much to the reader's right and up, in points. */
  readonly move: (right: number, up: number, isMore: boolean) => boolean;
  readonly remove: () => boolean;
}

/** What tells who looks, and who listens, which note is selected. */
export interface FrameState {
  readonly name: string;
  /** Its place in the sheet, as a part of its sides from 0 to 1. */
  readonly box: NoteBox;
  /** Whether the arrows move it: then a screen reader leaves them to the note. */
  readonly isMovable: boolean;
}

const percent = (part: number) => `${part * 100}%`;

/** The frame around the selected note of a page. It stays the same element while the note changes. */
export class NoteFrame {
  private readonly element: HTMLElement;

  constructor(sheet: HTMLElement, actions: FrameActions) {
    this.element = sheet.ownerDocument.createElement('div');
    this.element.className = FRAME_CLASS;
    // For the clicks and the program: the notes are no stops of the `Tab` key.
    this.element.tabIndex = -1;
    this.element.addEventListener('keydown', (event) => {
      if (isDone(event, actions)) {
        event.preventDefault();
      }
    });
    sheet.append(this.element);
  }

  update({ name, box, isMovable }: FrameState): void {
    const { element } = this;
    element.setAttribute('role', isMovable ? 'application' : 'group');
    element.setAttribute('aria-label', name);
    Object.assign(element.style, {
      left: percent(box.left),
      top: percent(box.top),
      width: percent(box.right - box.left),
      height: percent(box.bottom - box.top),
    });
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  remove(): void {
    this.element.remove();
  }
}

/** Whether the key was for the note. */
function isDone(event: KeyboardEvent, { move, remove }: FrameActions): boolean {
  const { key, shiftKey, ctrlKey, altKey, metaKey, repeat, defaultPrevented } = event;
  if (ctrlKey || altKey || metaKey || defaultPrevented) {
    return false;
  }
  if (key === 'Delete' || key === 'Backspace') {
    return remove();
  }
  if (!Object.hasOwn(ARROWS, key)) {
    return false;
  }
  const [right, up] = ARROWS[key];
  const step = shiftKey ? FAR : 1;
  return move(right * step, up * step, repeat);
}
