import type { PDFPageProxy } from 'pdfjs-dist';

import { BESIDE_CLASS } from './focus-keeper';
import { NoteBar } from './note-bar';
import { colorsFor } from './note-colors';
import { NoteField } from './note-field';
import { NoteFrame } from './note-frame';
import type { Corner } from './note-grip';
import { boxAround, boxOf, cornersOf, rightOf, type NoteBox } from './note-shapes';
import { changeOf, moveBy, shiftedBox, sizeBy, type NoteShift } from './note-shift';
import type { WjPdfNote, WjPdfNoteChange } from './note-types';
import type { PickedNote } from './notes';
import type { NotesViewOptions } from './notes-view';
import { pageViewport } from './page-viewport';
import type { WjPdfRotation } from './rotation';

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

/** A text that the reader has opened again. */
interface Rewriting {
  readonly note: WjPdfNote;
  readonly field: NoteField;
  /** Of the notes: the words do not go to a note of others that has the same id. */
  readonly origin: object | null;
}

/** How many times as large a button makes a note. */
const LARGER = 1.1;

/** The selected note of a page: its frame, its bar, and what the reader does to it. */
export class SelectedNote {
  private frame: NoteFrame | null = null;
  private bar: NoteBar | null = null;
  private dragged: Drag | null = null;
  private writing: Rewriting | null = null;

  constructor(
    private readonly sheet: HTMLElement,
    private readonly page: PDFPageProxy,
    private readonly options: NotesViewOptions,
    private readonly drawings: NoteDrawings,
  ) {}

  /** Puts the frame and the bar around the note, if it is on this page. */
  show(): void {
    const picked = this.options.picked();
    const drawn = picked && this.drawings.drawn(picked.note.id);
    if (!drawn) {
      this.remove();
      return;
    }
    const { note, element } = drawn;
    this.checkWriting(picked);
    // A note that has not changed can be drawn again, when there is more room.
    if (this.dragged && (this.dragged.element !== element || !picked.isOpen)) {
      this.drop(false);
    }
    this.frame ??= new NoteFrame(this.sheet, {
      move: (right, up, isMore) => this.move(right, up, isMore),
      remove: () => this.delete(),
      write: () => this.write(),
      next: () => {
        this.bar?.focus();
        return !!this.bar;
      },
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
    this.showBar(note, picked.isOpen);
    if (this.writing) {
      this.hide(true, element);
    }
  }

  /** Opens a text again, to change its words. Whether the reader may. */
  write(): boolean {
    this.bar?.save();
    const note = this.changeable();
    if (note?.kind !== 'text' || this.dragged) {
      return false;
    }
    if (!this.writing) {
      const { actions, kindName } = this.options;
      const ended = (isEscape: boolean) => this.endWriting(isEscape);
      const field = new NoteField(this.sheet, this.page, note, kindName('text'), ended);
      this.writing = { note, field, origin: actions.origin() };
      this.show();
    }
    return true;
  }

  /** Whether there is a note here to give it to. The browser gives it to nothing in a hidden page. */
  focus(): boolean {
    if (!this.frame || this.sheet.closest(`.${BESIDE_CLASS}`)) {
      return false;
    }
    this.frame.focus();
    return true;
  }

  /** Takes away the frame and the bar. */
  remove(): void {
    if (this.frame) {
      this.drop(false);
      this.frame.remove();
      this.frame = null;
      this.removeBar();
      this.endWriting(false);
      this.options.frameRemoved();
    }
  }

  /** The field stands for the note. */
  private hide(isHidden: boolean, element: SVGElement | undefined): void {
    this.frame?.hide(isHidden);
    this.bar?.hide(isHidden);
    if (element) element.style.visibility = isHidden ? 'hidden' : '';
  }

  /** Ends what is written on a note that the reader may no longer change, or that is not selected. */
  private checkWriting({ note, isOpen }: PickedNote): void {
    const { writing } = this;
    const isMine = writing?.note.id === note.id && writing.origin === this.options.actions.origin();
    if (!isMine || !isOpen) {
      this.endWriting(false);
    }
  }

  private endWriting(isEscape: boolean): void {
    const { writing } = this;
    if (!writing) {
      return;
    }
    this.writing = null;
    const { note, field, origin } = writing;
    this.hide(false, this.drawings.drawn(note.id)?.element);
    if (isEscape) this.focus();
    const { text, isChanged } = field;
    const place = field.place();
    field.remove();
    if (isChanged && origin === this.options.actions.origin()) {
      this.rewrite(note, text, place);
    }
    this.options.frameRemoved();
  }

  /** The words of the reader win over a change of the app, which has not seen them. */
  private rewrite(note: WjPdfNote, text: string, { x, y }: { x: number; y: number }): void {
    const { actions } = this.options;
    // The note may no longer be the selected one, which says whether its layer is open.
    if (actions.layers().find(({ id }) => id === note.layer)?.access !== 'open') {
      return;
    }
    if (!text) {
      this.delete(note.id);
      return;
    }
    const isMoved = note.kind === 'text' && (x !== note.x || y !== note.y);
    if (this.change(note.id, isMoved ? { text, x, y } : { text })) {
      actions.say('written');
    } else if (this.changeable()?.id === note.id) {
      actions.say('notWritten');
    }
  }

  private showBar(note: WjPdfNote, isOpen: boolean): void {
    // The reader may still read the comment of a note that is not to change.
    const isWanted = isOpen || !!note.comment;
    if (this.bar && !(isWanted && this.bar.isOf(note, isOpen))) {
      this.removeBar();
      this.options.frameRemoved();
    }
    if (!isWanted) {
      return;
    }
    this.bar ??= this.newBar(note, isOpen);
    this.bar.update({
      note,
      box: this.placeOf(boxOf(note, this.drawings.textWidth(note)), this.options.turn()),
      canShrink: !!this.sizeOf(note, false),
      canGrow: !!this.sizeOf(note, true),
    });
  }

  private newBar(note: WjPdfNote, isOpen: boolean): NoteBar {
    const { actions, texts } = this.options;
    const names = texts();
    const colors =
      note.kind === 'picture' ? [] : colorsFor(note.kind, note.color, actions.colors(), names);
    return new NoteBar(this.sheet, note, isOpen, names, colors, {
      paint: (color) => this.change(note.id, { color }),
      size: (isLarger) => this.size(isLarger),
      comment: (text) => this.change(note.id, { comment: text || undefined }),
      remove: () => this.delete(),
      leave: () => this.focus(),
    });
  }

  private removeBar(): void {
    const { bar } = this;
    this.bar = null;
    bar?.remove();
  }

  /** Changes the note, and draws it now while it is the selected one. */
  private change(id: string, change: WjPdfNoteChange): boolean {
    if (this.isClosed(id) || !this.options.actions.change(id, change)) {
      return false;
    }
    const now = this.changeable();
    // Without a bar, all this is going away.
    if (this.bar && now?.id === id) {
      this.drawings.redraw(now);
    }
    return true;
  }

  private isClosed(id: string): boolean {
    const picked = this.options.picked();
    return picked?.note.id === id && !picked.isOpen;
  }

  /** As a drag of the corner at the bottom right, for who cannot drag. */
  private size(isLarger: boolean): void {
    const note = this.changeable();
    const change = note && this.sizeOf(note, isLarger);
    if (change) {
      this.change(note.id, change);
    }
  }

  private sizeOf(note: WjPdfNote, isLarger: boolean): WjPdfNoteChange | null {
    const turn = this.options.turn();
    const textWidth = this.drawings.textWidth(note);
    const seen = this.seenBox(boxOf(note, textWidth), turn);
    const fixed = pageViewport(this.page, 1, turn).convertToPdfPoint(seen.left, seen.bottom);
    const scale = isLarger ? LARGER : 1 / LARGER;
    const shift = sizeBy(note, scale, fixed as number[], this.page.view, textWidth);
    return shift && changeOf(note, shift);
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

  private delete(id = this.changeable()?.id): boolean {
    if (id === undefined || this.isClosed(id) || !this.options.actions.remove(id)) {
      return false;
    }
    this.options.actions.say('noteDeleted');
    return true;
  }

  private take(corner: Corner | null, event: PointerEvent): boolean {
    // A comment that is being written changes the note.
    this.bar?.save();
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
    this.bar?.hide(true);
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
    this.bar?.hide(false);
    const { note, element, transform, shift } = dragged;
    if (transform === null) {
      element.removeAttribute('transform');
    } else {
      element.setAttribute('transform', transform);
    }
    const change = isKept && shift && this.changeable() === note ? changeOf(note, shift) : null;
    if (change) {
      this.change(note.id, change);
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

  /** In the sheet at a zoom of 1, or as the reader has turned it: there `bottom` is the side with the smaller number, at the top. */
  private seenBox(box: NoteBox, turn: WjPdfRotation = 0): NoteBox {
    const viewport = pageViewport(this.page, 1, turn);
    return boxAround(
      cornersOf(box).map(([x, y]) => viewport.convertToViewportPoint(x, y) as number[]),
    );
  }

  /** From the top left corner of the sheet, or of the page as the reader has turned it, as a part of its sides. */
  private placeOf(box: NoteBox, turn?: WjPdfRotation): NoteBox {
    const { width, height } = pageViewport(this.page, 1, turn);
    const { left, right, bottom, top } = this.seenBox(box, turn);
    return { left: left / width, right: right / width, top: bottom / height, bottom: top / height };
  }
}
