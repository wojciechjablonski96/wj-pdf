import type { PDFPageProxy } from 'pdfjs-dist';

import { NoteFrame } from './note-frame';
import type { Corner } from './note-grip';
import { boxAround, boxOf, cornersOf, rightOf, type NoteBox } from './note-shapes';
import { changeOf, moveBy, shiftedBox, sizeBy, type NoteShift } from './note-shift';
import type { WjPdfNote } from './note-types';
import type { NotesViewOptions } from './notes-view';
import { pageViewport } from './page-viewport';

/** A note as it is on the page now. */
export interface DrawnNote {
  readonly note: WjPdfNote;
  readonly element: SVGElement;
}

/** What the selected note needs of its page. */
export interface NoteDrawings {
  /** `null` when it is not on this page. */
  readonly drawn: (id: string) => DrawnNote | null;
  readonly nameOf: (note: WjPdfNote) => string;
  /** In points, as the browser has written it. `undefined` for what is no text. */
  readonly textWidth: (note: WjPdfNote) => number | undefined;
  /** Draws a note again that has changed, without waiting for who watches the notes. */
  readonly redraw: (note: WjPdfNote) => void;
}

/** A drag that is on. The note changes only at its end: until then only its drawing moves. */
interface Drag extends DrawnNote {
  /** Of the element, before the drag. */
  readonly transform: string | null;
  /** Where the pointer began, in the units of the file, and the corner that stays, to size it. */
  readonly start: readonly number[];
  readonly fixed: readonly number[] | null;
  readonly textWidth: number | undefined;
  shift: NoteShift | null;
}

/** The selected note of a page: its frame, and what the reader does to it with the keys and the pointer. */
export class SelectedNote {
  private frame: NoteFrame | null = null;
  private dragged: Drag | null = null;

  constructor(
    private readonly sheet: HTMLElement,
    private readonly page: PDFPageProxy,
    private readonly options: NotesViewOptions,
    private readonly drawings: NoteDrawings,
  ) {}

  /** Puts the frame around the note, if it is on this page. */
  show(): void {
    const picked = this.options.picked();
    const drawn = picked && this.drawings.drawn(picked.note.id);
    if (!drawn) {
      this.remove();
      return;
    }
    const { note, element } = drawn;
    // A note that has not changed can be drawn again, when there is more room.
    if (this.dragged && (this.dragged.element !== element || !picked.isOpen)) {
      this.drop(false);
    }
    this.frame ??= new NoteFrame(this.sheet, {
      move: (right, up, isMore) => this.move(right, up, isMore),
      remove: () => this.delete(),
      take: (corner, event) => this.take(corner, event),
      drag: (event) => this.drag(event),
      drop: (isKept) => {
        this.drop(isKept);
        this.show();
      },
    });
    const box = boxOf(note, this.drawings.textWidth(note));
    const { shift } = this.dragged ?? {};
    this.frame.update({
      name: this.drawings.nameOf(note),
      box: this.placeOf(shift ? shiftedBox(box, shift) : box),
      isMovable: picked.isOpen && note.kind !== 'highlight',
    });
  }

  focus(): void {
    this.frame?.focus();
  }

  /** Takes away the frame. */
  remove(): void {
    if (this.frame) {
      this.drop(false);
      this.frame.remove();
      this.frame = null;
      this.options.frameRemoved();
    }
  }

  /** The note that the reader may change now. Another key may have changed it since it was drawn. */
  private changeable(): WjPdfNote | null {
    const picked = this.options.picked();
    return picked?.isOpen && this.drawings.drawn(picked.note.id) ? picked.note : null;
  }

  private move(right: number, up: number, isMore: boolean): boolean {
    const note = this.changeable();
    if (!note || note.kind === 'highlight') {
      return false;
    }
    // At the edge of the page, or during a drag, the arrows do not begin to scroll.
    if (this.dragged) {
      return true;
    }
    const [across, along] = rightOf(pageViewport(this.page, 1, this.options.turn()).rotation);
    const shift = moveBy(
      note,
      right * across - up * along,
      right * along + up * across,
      this.page.view,
      this.drawings.textWidth(note),
    );
    const change = shift && changeOf(note, shift);
    if (!change) {
      return true;
    }
    const { actions } = this.options;
    return isMore ? actions.changeMore(note.id, change) : actions.change(note.id, change);
  }

  private delete(): boolean {
    const note = this.changeable();
    if (!note || !this.options.actions.remove(note.id)) {
      return false;
    }
    this.options.actions.say('noteDeleted');
    return true;
  }

  private take(corner: Corner | null, event: PointerEvent): boolean {
    const note = this.changeable();
    const drawn = note && this.drawings.drawn(note.id);
    if (!drawn || drawn.note !== note || note.kind === 'highlight') {
      return false;
    }
    const textWidth = this.drawings.textWidth(note);
    this.dragged = {
      ...drawn,
      transform: drawn.element.getAttribute('transform'),
      start: this.placeUnder(event),
      fixed: corner && this.opposite(corner, boxOf(note, textWidth)),
      textWidth,
      shift: null,
    };
    return true;
  }

  private drag(event: PointerEvent): boolean {
    const { dragged } = this;
    if (!dragged || this.changeable() !== dragged.note) {
      this.drop(false);
      this.show();
      return false;
    }
    const { note, element, transform, textWidth } = dragged;
    dragged.shift = this.shiftOf(dragged, this.placeUnder(event));
    const { scale, right, up } = dragged.shift ?? { scale: 1, right: 0, up: 0 };
    element.setAttribute(
      'transform',
      `matrix(${scale} 0 0 ${scale} ${right} ${up}) ${transform ?? ''}`,
    );
    this.frame?.place(this.placeOf(shiftedBox(boxOf(note, textWidth), { scale, right, up })));
    return true;
  }

  private shiftOf({ note, start, fixed, textWidth }: Drag, [x, y]: readonly number[]) {
    const { view } = this.page;
    if (!fixed) {
      return moveBy(note, x - start[0], y - start[1], view, textWidth);
    }
    // As far as the pointer has gone along the line between the two corners.
    const [across, up] = [start[0] - fixed[0], start[1] - fixed[1]];
    const along = (x - fixed[0]) * across + (y - fixed[1]) * up;
    const length = across * across + up * up;
    return length ? sizeBy(note, along / length, fixed, view, textWidth) : null;
  }

  private drop(isKept: boolean): void {
    const { dragged } = this;
    if (!dragged) {
      return;
    }
    this.dragged = null;
    const { note, element, transform, shift } = dragged;
    if (transform === null) {
      element.removeAttribute('transform');
    } else {
      element.setAttribute('transform', transform);
    }
    const change = isKept && shift && this.changeable() === note ? changeOf(note, shift) : null;
    if (change && this.options.actions.change(note.id, change)) {
      const now = this.changeable();
      if (now) {
        this.drawings.redraw(now);
      }
    }
  }

  /** The place of the file under the pointer, also out of the page. */
  private placeUnder({ clientX, clientY }: PointerEvent): number[] {
    const { left, top, width, height } = this.sheet.getBoundingClientRect();
    const viewport = pageViewport(this.page, 1, this.options.turn());
    return viewport.convertToPdfPoint(
      ((clientX - left) / width) * viewport.width,
      ((clientY - top) / height) * viewport.height,
    ) as number[];
  }

  /** The corner that stays when another one is dragged, in the units of the file. */
  private opposite({ isRight, isBottom }: Corner, box: NoteBox): number[] {
    const viewport = pageViewport(this.page, 1);
    const seen = this.seenBox(box);
    return viewport.convertToPdfPoint(
      isRight ? seen.left : seen.right,
      isBottom ? seen.bottom : seen.top,
    ) as number[];
  }

  /** In the sheet at a zoom of 1: there `bottom` is the side with the smaller number, at the top. */
  private seenBox(box: NoteBox): NoteBox {
    const viewport = pageViewport(this.page, 1);
    return boxAround(
      cornersOf(box).map(([x, y]) => viewport.convertToViewportPoint(x, y) as number[]),
    );
  }

  /** From the top left corner of the sheet, as a part of its sides. */
  private placeOf(box: NoteBox): NoteBox {
    const { width, height } = pageViewport(this.page, 1);
    const { left, right, bottom, top } = this.seenBox(box);
    return { left: left / width, right: right / width, top: bottom / height, bottom: top / height };
  }
}
