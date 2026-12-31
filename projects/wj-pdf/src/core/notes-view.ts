import type { PDFPageProxy } from 'pdfjs-dist';

import { shortText } from './addresses';
import { NoteFrame } from './note-frame';
import { boxOf, isNoteAt, LINE_HEIGHT, linesOf, movedBy, rightOf } from './note-shapes';
import type {
  WjPdfDrawing,
  WjPdfHighlight,
  WjPdfNote,
  WjPdfPicture,
  WjPdfTextNote,
} from './note-types';
import type { Notes, PickedNote } from './notes';
import { pageSize, pageViewport } from './page-viewport';
import { pictureSize } from './picture-size';
import type { WjPdfRotation } from './rotation';
import type { Signal } from './signals';

/** In characters, for each part of the name of a note. */
const MAX_NAME = 200;

/**
 * How many pixels the pictures of a page may declare together. The browser needs 4 bytes for each one,
 * and there are some pages near the window. A choice: a photo of a telephone has 12 to 50 millions.
 */
export const MAX_PAGE_PIXELS = 64_000_000;

/**
 * How many lines the texts of a page may have together: a text can be 10,000 empty ones, and each line is
 * an element. Hundreds of times those of a full page.
 */
export const MAX_PAGE_LINES = 20_000;

/** How far from a note a click may be, in pixels of the screen: a line can be thinner than a finger. */
const NEAR = 4;

export interface NotesViewOptions {
  /** The name of a kind of note, for screen readers. */
  readonly kindName: (kind: WjPdfNote['kind']) => string;
  /** How the reader has turned the pages. */
  readonly turn: () => WjPdfRotation;
  /** The selected note, on any page, as it is now. */
  readonly picked: Signal<PickedNote | null>;
  /** What the reader does to it. */
  readonly actions: Pick<Notes, 'change' | 'changeMore' | 'remove' | 'say'>;
  /** Something that may have the focus has left the DOM. */
  readonly frameRemoved: () => void;
}

/** What the notes of a page take, or what is left for them. */
interface Room {
  pixels: number;
  lines: number;
}

/** A note that is in the DOM. */
interface Shown {
  readonly note: WjPdfNote;
  readonly element: SVGElement;
  readonly takes: Room;
  /** There was no room for its picture, or for all its lines. */
  readonly isCut: boolean;
}

/** Enough for any screen, and short. */
const short = (value: number) => String(Math.round(value * 100) / 100);

/** From the text or the picture of a note to the page: `x` goes to the reader's right, `y` down. */
function towards(rotation: number, x: number, y: number): string {
  const [right, up] = rightOf(rotation);
  return `matrix(${right} ${up} ${up} ${-right} ${short(x)} ${short(y)})`;
}

/** Points, as `x` and `y` in turn, joined by a line. */
function pathOf(points: readonly number[]): string {
  let path = '';
  for (let at = 0; at < points.length; at += 2) {
    path += `${at ? 'L' : 'M'}${short(points[at])} ${short(points[at + 1])}`;
  }
  // A line of one point is a dot, which a browser draws only for a line that goes somewhere.
  return points.length === 2 ? `${path}L${short(points[0])} ${short(points[1])}` : path;
}

/** The notes over one page, which is drawn at a zoom of 1: the styles do the rest. */
export class NotesView {
  private readonly shown = new Map<string, Shown>();
  private readonly free: Room = { pixels: MAX_PAGE_PIXELS, lines: MAX_PAGE_LINES };
  /** Under the others, and they let the page be seen. */
  private readonly highlights: SVGSVGElement;
  private readonly others: SVGSVGElement;
  /** In the order of the screen, from the lowest. */
  private inOrder: readonly WjPdfNote[] = [];
  private frame: NoteFrame | null = null;
  /** `false` for a file whose numbers are not places. */
  private readonly isPossible: boolean;

  constructor(
    private readonly sheet: HTMLElement,
    private readonly page: PDFPageProxy,
    private readonly options: NotesViewOptions,
  ) {
    const matrix = pageViewport(page, 1).transform as number[];
    this.isPossible = matrix.every(Number.isFinite);
    const { width, height } = pageSize(page);
    const newRoot = () => {
      const root = this.make('svg');
      root.setAttribute('class', 'wj-pdf-notes');
      root.setAttribute('viewBox', `0 0 ${width} ${height}`);
      root.setAttribute('preserveAspectRatio', 'none');
      this.add(root, 'g').setAttribute('transform', `matrix(${matrix.join(' ')})`);
      return root;
    };
    this.highlights = newRoot();
    this.highlights.classList.add('wj-pdf-highlights');
    this.others = newRoot();
  }

  /** In this order. A note that is the same object keeps its element. */
  update(notes: readonly WjPdfNote[]): void {
    if (!this.isPossible) {
      return;
    }
    const wanted = new Map(notes.map((note) => [note.id, note]));
    this.removeOthers(wanted);
    const highlights: SVGElement[] = [];
    const others: SVGElement[] = [];
    for (const note of notes) {
      const { element } = this.shown.get(note.id) ?? this.show(note);
      (note.kind === 'highlight' ? highlights : others).push(element);
    }
    this.fill(this.others, others);
    this.fill(this.highlights, highlights);
    const isUnder = ({ kind }: WjPdfNote) => kind === 'highlight';
    this.inOrder = [...notes.filter(isUnder), ...notes.filter((note) => !isUnder(note))];
    this.showFrame();
  }

  /** Puts the frame around the selected note, if it is on this page. */
  showFrame(): void {
    const picked = this.options.picked();
    const note = picked && this.shown.get(picked.note.id)?.note;
    if (!note) {
      this.removeFrame();
      return;
    }
    this.frame ??= new NoteFrame(this.sheet, {
      move: (right, up, isMore) => this.move(right, up, isMore),
      remove: () => this.delete(),
    });
    this.frame.update({
      name: this.nameOf(note),
      box: this.placeOf(note),
      isMovable: picked.isOpen && note.kind !== 'highlight',
    });
  }

  /** Gives the focus to the selected note. */
  focus(): void {
    this.frame?.focus();
  }

  /** The id of the highest note at a place of the page, or near it. */
  noteAt(x: number, y: number): string | null {
    const [left, bottom, right, top] = this.page.view;
    const { width, height } = this.sheet.getBoundingClientRect();
    // Turned or not, the area is the same.
    const near = NEAR / Math.sqrt((width * height) / ((right - left) * (top - bottom)));
    const isHere = (note: WjPdfNote) => isNoteAt(note, x, y, near, this.textWidth(note));
    for (let index = this.inOrder.length - 1; index >= 0; index--) {
      if (isHere(this.inOrder[index])) {
        return this.inOrder[index].id;
      }
    }
    return null;
  }

  /** For good. */
  remove(): void {
    this.removeFrame();
    this.highlights.remove();
    this.others.remove();
    this.shown.clear();
  }

  private removeFrame(): void {
    if (this.frame) {
      this.frame.remove();
      this.frame = null;
      this.options.frameRemoved();
    }
  }

  /** The note that the reader may change now. Another key may have changed it since it was drawn. */
  private changeable(): WjPdfNote | null {
    const picked = this.options.picked();
    return picked?.isOpen && this.shown.has(picked.note.id) ? picked.note : null;
  }

  private move(right: number, up: number, isMore: boolean): boolean {
    const note = this.changeable();
    if (!note || note.kind === 'highlight') {
      return false;
    }
    const [across, along] = rightOf(pageViewport(this.page, 1, this.options.turn()).rotation);
    const change = movedBy(
      note,
      right * across - up * along,
      right * along + up * across,
      this.page.view,
      this.textWidth(note),
    );
    if (change) {
      const { actions } = this.options;
      return isMore ? actions.changeMore(note.id, change) : actions.change(note.id, change);
    }
    // At the edge of the page the arrows do not begin to scroll.
    return true;
  }

  private delete(): boolean {
    const note = this.changeable();
    if (!note || !this.options.actions.remove(note.id)) {
      return false;
    }
    this.options.actions.say('noteDeleted');
    return true;
  }

  /** In points, as the browser has written it. */
  private textWidth(note: WjPdfNote): number | undefined {
    const element = note.kind === 'text' ? this.shown.get(note.id)?.element : null;
    if (!(element instanceof SVGTextElement)) {
      return undefined;
    }
    const { x, width } = element.getBBox();
    return x + width || undefined;
  }

  /** From the top left corner of the sheet, as a part of its sides. */
  private placeOf(note: WjPdfNote) {
    const { left, bottom, right, top } = boxOf(note, this.textWidth(note));
    const viewport = pageViewport(this.page, 1);
    const { width, height } = pageSize(this.page);
    const [x1, y1] = viewport.convertToViewportPoint(left, bottom) as number[];
    const [x2, y2] = viewport.convertToViewportPoint(right, top) as number[];
    return {
      left: Math.min(x1, x2) / width,
      right: Math.max(x1, x2) / width,
      top: Math.min(y1, y2) / height,
      bottom: Math.max(y1, y2) / height,
    };
  }

  /** Takes away what has changed too, and what may find some room now. */
  private removeOthers(wanted: ReadonlyMap<string, WjPdfNote>): void {
    let isRoomMade = false;
    for (const [id, { note, element, takes }] of this.shown) {
      if (wanted.get(id) !== note) {
        element.remove();
        this.shown.delete(id);
        isRoomMade ||= takes.pixels + takes.lines > 0;
        this.giveBack(takes);
      }
    }
    if (isRoomMade) {
      for (const [id, { element, takes, isCut }] of this.shown) {
        if (isCut) {
          element.remove();
          this.shown.delete(id);
          this.giveBack(takes);
        }
      }
    }
  }

  private take(pixels: number, lines: number): Room {
    this.free.pixels -= pixels;
    this.free.lines -= lines;
    return { pixels, lines };
  }

  /** Once: then it takes nothing. */
  private giveBack(takes: Room): void {
    this.free.pixels += takes.pixels;
    this.free.lines += takes.lines;
    takes.pixels = 0;
    takes.lines = 0;
  }

  /** Moves only the elements that are not in their place. */
  private fill(root: SVGSVGElement, elements: readonly SVGElement[]): void {
    if (!elements.length) {
      root.remove();
      return;
    }
    const group = root.firstElementChild!;
    let next: SVGElement | null = null;
    for (const element of elements.slice().reverse()) {
      if (element.parentNode !== group || element.nextSibling !== next) {
        group.insertBefore(element, next);
      }
      next = element;
    }
    if (!root.parentNode) {
      const isUnder = root === this.highlights && this.others.parentNode === this.sheet;
      this.sheet.insertBefore(root, isUnder ? this.others : null);
    }
  }

  private show(note: WjPdfNote): Shown {
    const shown = this.newShown(note);
    shown.element.setAttribute('role', 'img');
    shown.element.setAttribute('aria-label', this.nameOf(note));
    this.shown.set(note.id, shown);
    return shown;
  }

  private nameOf(note: WjPdfNote): string {
    let words: string | undefined;
    if (note.kind === 'highlight' || note.kind === 'text') {
      words = note.text;
    } else if (note.kind === 'picture') {
      words = note.alt;
    }
    return [
      this.options.kindName(note.kind),
      shortText(words, MAX_NAME),
      shortText(note.comment, MAX_NAME),
    ]
      .filter(Boolean)
      .join(', ');
  }

  private newShown(note: WjPdfNote): Shown {
    switch (note.kind) {
      case 'highlight':
        return { note, element: this.newHighlight(note), takes: this.take(0, 0), isCut: false };
      case 'drawing':
        return { note, element: this.newDrawing(note), takes: this.take(0, 0), isCut: false };
      case 'text':
        return this.newText(note);
      case 'picture':
        return this.newPicture(note);
    }
  }

  private newHighlight({ quads, color, opacity }: WjPdfHighlight): SVGElement {
    const path = this.make('path');
    // The file has the two corners on the left, or on the right, one after the other.
    const areas = quads.map(([ax, ay, bx, by, cx, cy, dx, dy]) =>
      pathOf([ax, ay, bx, by, dx, dy, cx, cy]),
    );
    path.setAttribute('d', areas.map((area) => `${area}Z`).join(''));
    path.style.fill = color;
    path.style.fillOpacity = String(opacity);
    return path;
  }

  private newDrawing({ lines, color, opacity, thickness }: WjPdfDrawing): SVGElement {
    const path = this.make('path');
    path.setAttribute('d', lines.map(pathOf).join(''));
    Object.assign(path.style, {
      fill: 'none',
      stroke: color,
      strokeOpacity: String(opacity),
      strokeWidth: String(thickness),
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    });
    return path;
  }

  private newText(note: WjPdfTextNote): Shown {
    const { text, x, y, size, color, rotation } = note;
    const element = this.make('text');
    element.setAttribute('transform', towards(rotation, x, y));
    element.style.fill = color;
    element.style.fontSize = `${size}px`;
    // An empty line only moves the next ones.
    const lines = [...linesOf(text).entries()].filter(([, line]) => line);
    const drawn = lines.slice(0, this.free.lines);
    for (const [index, line] of drawn) {
      const part = this.add(element, 'tspan');
      part.setAttribute('x', '0');
      part.setAttribute('y', short(size * (1 + LINE_HEIGHT * index)));
      part.textContent = line;
    }
    const takes = this.take(0, drawn.length);
    return { note, element, takes, isCut: drawn.length < lines.length };
  }

  private newPicture(note: WjPdfPicture): Shown {
    const { x, y, width, height, rotation, data } = note;
    const [right, up] = rightOf(rotation);
    const isAcross = right === 0;
    const sides = {
      width: short(isAcross ? height : width),
      height: short(isAcross ? width : height),
    };
    const element = this.make('g');
    // The corner that was the first one for who put it there.
    const isRight = right < 0 || up < 0;
    const isTop = right > 0 || up < 0;
    const [left, top] = [isRight ? x + width : x, isTop ? y + height : y];
    element.setAttribute('transform', towards(rotation, left, top));
    const add = (name: 'image' | 'rect') => {
      const part = this.add(element, name);
      part.setAttribute('width', sides.width);
      part.setAttribute('height', sides.height);
      return part;
    };
    const size = pictureSize(data);
    const pixels = size ? size.width * size.height : 0;
    const isCut = pixels > this.free.pixels;
    const shown = { note, element, takes: this.take(isCut ? 0 : pixels, 0), isCut };
    if (!size || isCut) {
      add('rect');
      return shown;
    }
    const image = add('image');
    image.setAttribute('preserveAspectRatio', 'none');
    image.addEventListener(
      'error',
      () => {
        this.giveBack(shown.takes);
        image.remove();
        add('rect');
      },
      { once: true },
    );
    image.setAttribute('href', data);
    return shown;
  }

  private make<K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] {
    return this.sheet.ownerDocument.createElementNS('http://www.w3.org/2000/svg', name);
  }

  private add<K extends keyof SVGElementTagNameMap>(
    parent: SVGElement,
    name: K,
  ): SVGElementTagNameMap[K] {
    return parent.appendChild(this.make(name));
  }
}
