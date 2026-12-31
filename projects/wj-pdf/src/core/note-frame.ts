import { followGrip, type Corner, type GripActions } from './note-grip';
import type { NoteBox } from './note-shapes';
import { FRAME_CLASS, isPlainTab } from './tab-order';

/** On the frame of a note that the reader can move: the pointer takes it. */
const MOVABLE_CLASS = 'wj-pdf-note-movable';
const HANDLE_CLASS = 'wj-pdf-note-handle';

/** The keys that move a note: to the right and up, for the reader. */
const ARROWS: Readonly<Record<string, readonly [right: number, up: number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** In points, with `Shift`. */
const FAR = 10;

const CORNERS: readonly Corner[] = [false, true].flatMap((isBottom) =>
  [false, true].map((isRight) => ({ isRight, isBottom })),
);

export interface FrameActions extends GripActions {
  /** Whether the note can move. By this much to the reader's right and up, in points. */
  readonly move: (right: number, up: number, isMore: boolean) => boolean;
  readonly remove: () => boolean;
  /** Opens a text again. Whether the note is one. */
  readonly write: () => boolean;
  /** Gives the focus to the bar. Whether there is one. */
  readonly next: () => boolean;
}

/** What tells who looks, and who listens, which note is selected. */
export interface FrameState {
  readonly name: string;
  /** Its place in the sheet, as a part of its sides from 0 to 1. */
  readonly box: NoteBox;
  /** Whether the arrows and the pointer move it: then a screen reader leaves the arrows to the note. */
  readonly isMovable: boolean;
}

const percent = (part: number) => `${part * 100}%`;

/** The frame around the selected note of a page. It stays the same element while the note changes. */
export class NoteFrame {
  private readonly element: HTMLElement;
  private readonly stopDrag: () => boolean;

  constructor(sheet: HTMLElement, actions: FrameActions) {
    this.element = sheet.ownerDocument.createElement('div');
    this.element.className = FRAME_CLASS;
    // For the clicks and the program: the notes are no stops of the `Tab` key.
    this.element.tabIndex = -1;
    const handles = new Map(CORNERS.map((corner) => [this.newHandle(corner), corner]));
    this.stopDrag = followGrip(this.element, handles, actions);
    this.element.addEventListener('keydown', (event) => {
      const isEnd = event.key === 'Escape' && !event.defaultPrevented && this.stopDrag();
      if (isEnd || isDone(event, actions)) {
        event.preventDefault();
      }
    });
    sheet.append(this.element);
  }

  update({ name, box, isMovable }: FrameState): void {
    const { element } = this;
    element.setAttribute('role', isMovable ? 'application' : 'group');
    element.setAttribute('aria-label', name);
    element.classList.toggle(MOVABLE_CLASS, isMovable);
    this.place(box);
  }

  /** Only its place. */
  place({ left, top, right, bottom }: NoteBox): void {
    Object.assign(this.element.style, {
      left: percent(left),
      top: percent(top),
      width: percent(right - left),
      height: percent(bottom - top),
    });
  }

  hide(isHidden: boolean): void {
    this.element.hidden = isHidden;
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  remove(): void {
    this.element.remove();
  }

  private newHandle({ isRight, isBottom }: Corner): HTMLElement {
    const handle = this.element.ownerDocument.createElement('span');
    handle.className = HANDLE_CLASS;
    handle.style.left = percent(Number(isRight));
    handle.style.top = percent(Number(isBottom));
    // The page may be turned: which way the arrow goes is seen only on the screen.
    handle.addEventListener('pointerenter', () => {
      const [mine, all] = [handle, this.element].map((part) => part.getBoundingClientRect());
      const isAfter = mine.left + mine.width / 2 > all.left + all.width / 2;
      const isUnder = mine.top + mine.height / 2 > all.top + all.height / 2;
      handle.style.cursor = isAfter === isUnder ? 'nwse-resize' : 'nesw-resize';
    });
    return this.element.appendChild(handle);
  }
}

/** Whether the key was for the note. */
function isDone(event: KeyboardEvent, { move, remove, write, next }: FrameActions): boolean {
  if (isPlainTab(event)) {
    return next();
  }
  const { key, shiftKey, ctrlKey, altKey, metaKey, repeat, defaultPrevented } = event;
  if (ctrlKey || altKey || metaKey || defaultPrevented) {
    return false;
  }
  if (key === 'Delete' || key === 'Backspace') {
    return remove();
  }
  if (key === 'Enter') {
    return !shiftKey && !repeat && write();
  }
  if (!Object.hasOwn(ARROWS, key)) {
    return false;
  }
  const [right, up] = ARROWS[key];
  const step = shiftKey ? FAR : 1;
  return move(right * step, up * step, repeat);
}
