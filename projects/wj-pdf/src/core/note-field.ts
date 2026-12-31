import type { PDFPageProxy } from 'pdfjs-dist';

import { MAX_TEXT } from './note-check';
import type { WjPdfNotePlace, WjPdfTextNote } from './note-types';
import { rounded } from './page-point';
import { pageSize, pageViewport } from './page-viewport';
import { toRotation } from './rotation';
import { isOnNoteBar } from './selection';
import { NOTE_FIELD_CLASS } from './tab-order';

/** What the field is for: a note that is there, or one that begins. */
export type FieldNote = Pick<WjPdfTextNote, 'x' | 'y' | 'rotation' | 'size' | 'color' | 'text'>;

/** Turns an element about its corner, and brings it back over the page. */
const TURNS: Readonly<Record<number, string>> = {
  0: 'none',
  90: 'rotate(90deg) translateY(-100%)',
  180: 'rotate(180deg) translate(-100%, -100%)',
  270: 'rotate(270deg) translateX(-100%)',
};

const percent = (part: number) => `${Math.max(0, part) * 100}%`;

/**
 * The field where the reader writes a text on a page, with the letters that the note will have. It goes
 * with the page when that turns or grows, and it stays inside while there is room.
 */
export class NoteField {
  /** As large as the page, and turned as the text is. */
  private readonly paper: HTMLElement;
  private readonly box: HTMLElement;
  private readonly field: HTMLTextAreaElement;
  private readonly viewport: ReturnType<typeof pageViewport>;
  /** How the browser has the text of the note: with its own ends of the lines. */
  private readonly before: string;
  private readonly stop = new AbortController();
  /** Of the note, as of the last letter: a page that goes away has no places any more. */
  private placed: Pick<WjPdfNotePlace, 'x' | 'y'>;

  constructor(
    sheet: HTMLElement,
    page: PDFPageProxy,
    private readonly note: FieldNote,
    name: string,
    /** Told once, with the field still there. */
    private readonly ended: (isEscape: boolean) => void,
  ) {
    this.placed = { x: note.x, y: note.y };
    const make = (tag: string) => sheet.ownerDocument.createElement(tag);
    // How the reader would turn the page to have the text upright.
    const turn = (note.rotation - toRotation(page.rotate) + 360) % 360;
    this.viewport = pageViewport(page, 1, turn);
    this.paper = make('div');
    this.paper.className = 'wj-pdf-note-paper';
    this.paper.style.transform = TURNS[(360 - turn) % 360];
    const { width, height } = pageSize(page, turn);
    this.paper.style.setProperty('--wj-pdf-sheet-width', String(width));
    this.paper.style.setProperty('--wj-pdf-sheet-height', String(height));

    this.box = make('div');
    this.box.className = NOTE_FIELD_CLASS;
    this.box.style.color = note.color;
    const [across, up] = this.viewport.transform as number[];
    const size = note.size * Math.hypot(across, up);
    this.box.style.setProperty('--wj-pdf-note-size', String(size));
    this.field = this.box.appendChild(make('textarea')) as HTMLTextAreaElement;
    this.addField(name);
    this.before = this.field.value;

    // What is before the field gives way when there is no room after it.
    const [left, top] = this.start();
    const row = make('div');
    row.className = 'wj-pdf-note-row';
    const spaces = [
      [row, left / this.viewport.width],
      [this.paper, top / this.viewport.height],
    ] as const;
    for (const [parent, part] of spaces) {
      parent.appendChild(make('span')).style.flexBasis = percent(part);
    }
    row.append(this.box);
    this.paper.append(row);
    sheet.append(this.paper);
    this.field.focus({ preventScroll: true });
    this.field.setSelectionRange(this.before.length, this.before.length);
    this.follow();
  }

  /** What is written. Only blanks are no text. */
  get text(): string {
    return this.field.value.trimEnd();
  }

  get isChanged(): boolean {
    return this.text !== this.before.trimEnd();
  }

  get isFocused(): boolean {
    return (this.field.getRootNode() as Document | ShadowRoot).activeElement === this.field;
  }

  /** Where the note is to be: that of the note, if the field had not to move. */
  place(): Pick<WjPdfNotePlace, 'x' | 'y'> {
    const { offsetWidth, offsetHeight } = this.paper;
    if (!offsetWidth || !offsetHeight) {
      return this.placed;
    }
    const { x, y } = this.note;
    const [left, top] = this.start();
    // In whole pixels.
    const moved = (seen: number, pixels: number, expected: number) =>
      Math.abs(seen - expected) * pixels > 1 ? seen : expected;
    const [across, down] = [offsetWidth / this.viewport.width, offsetHeight / this.viewport.height];
    const now = [
      moved(this.box.offsetLeft / across, across, left),
      moved(this.box.offsetTop / down, down, top),
    ];
    if (now[0] === left && now[1] === top) {
      return { x, y };
    }
    const [toX, toY] = this.viewport.convertToPdfPoint(now[0], now[1]) as number[];
    return { x: rounded(toX), y: rounded(toY) };
  }

  /** Only to be seen, until the note is there. */
  freeze(): void {
    this.stop.abort();
    this.paper.inert = true;
  }

  remove(): void {
    // Some browsers tell that the focus is lost, and others do not.
    this.stop.abort();
    this.paper.remove();
  }

  private start(): number[] {
    return this.viewport.convertToViewportPoint(this.note.x, this.note.y) as number[];
  }

  private addField(name: string): void {
    const { field } = this;
    field.rows = 1;
    field.cols = 1;
    field.wrap = 'off';
    field.maxLength = MAX_TEXT;
    field.setAttribute('aria-label', name);
    field.value = this.note.text;
    // The box is as large as this, and the field as the box.
    const grow = () => {
      this.box.dataset['text'] = field.value;
      this.placed = this.place();
    };
    field.addEventListener('input', grow);
    grow();
  }

  private follow(): void {
    const { signal } = this.stop;
    const end = (isEscape: boolean) => {
      this.stop.abort();
      this.ended(isEscape);
    };
    this.field.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
          event.preventDefault();
          end(true);
        }
      },
      { signal },
    );
    this.field.addEventListener(
      'blur',
      () => {
        // It keeps the focus of its page while the reader is in another window.
        if (!this.isFocused) end(false);
      },
      { signal },
    );
    // A touch does not always take the focus away. A drag that selects what is written can end outside.
    let isInside = false;
    const { ownerDocument } = this.field;
    const first = { capture: true, signal };
    ownerDocument.addEventListener(
      'pointerdown',
      (event) => (isInside = isOnNoteBar(event.composedPath()[0])),
      first,
    );
    ownerDocument.addEventListener(
      'click',
      (event) => {
        // Not a click of the keyboard.
        if (!isInside && event.detail > 0) end(false);
      },
      first,
    );
  }
}
