import type { PDFPageProxy } from 'pdfjs-dist';

import { shortText } from './addresses';
import { LINE_HEIGHT, linesOf, rightOf } from './note-shapes';
import type {
  WjPdfDrawing,
  WjPdfHighlight,
  WjPdfNote,
  WjPdfPicture,
  WjPdfTextNote,
} from './note-types';
import { pageSize, pageViewport } from './page-viewport';
import { pictureSize } from './picture-size';

/** In characters, for each part of the name of a note. */
const MAX_NAME = 200;

/**
 * How many pixels the pictures of a page may declare together. The browser needs 4 bytes for each one,
 * and there are some pages near the window. A choice: a photo of a telephone has 12 to 50 millions.
 */
export const MAX_PAGE_PIXELS = 64_000_000;

/** A note that is in the DOM. */
interface Shown {
  readonly note: WjPdfNote;
  readonly element: SVGElement;
  /** Those that its picture takes. */
  pixels: number;
  /** Its picture had no room. */
  readonly isRefused: boolean;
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
  /** Under the others, and they let the page be seen. */
  private readonly highlights: SVGSVGElement;
  private readonly others: SVGSVGElement;
  /** `false` for a file whose numbers are not places. */
  private readonly isPossible: boolean;

  constructor(
    private readonly sheet: HTMLElement,
    page: PDFPageProxy,
    /** The name of a kind of note, for screen readers. */
    private readonly kindName: (kind: WjPdfNote['kind']) => string,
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
  }

  remove(): void {
    this.highlights.remove();
    this.others.remove();
    this.shown.clear();
  }

  /** Takes away what has changed too, and what may find some room now. */
  private removeOthers(wanted: ReadonlyMap<string, WjPdfNote>): void {
    let isRoomMade = false;
    for (const [id, { note, element, pixels }] of this.shown) {
      if (wanted.get(id) !== note) {
        element.remove();
        this.shown.delete(id);
        isRoomMade ||= pixels > 0;
      }
    }
    if (isRoomMade) {
      for (const [id, { element, isRefused }] of this.shown) {
        if (isRefused) {
          element.remove();
          this.shown.delete(id);
        }
      }
    }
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
    const shown = note.kind === 'picture' ? this.newPicture(note) : this.newShape(note);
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
    return [this.kindName(note.kind), shortText(words, MAX_NAME), shortText(note.comment, MAX_NAME)]
      .filter(Boolean)
      .join(', ');
  }

  private newShape(note: WjPdfHighlight | WjPdfDrawing | WjPdfTextNote): Shown {
    return { note, element: this.newElement(note), pixels: 0, isRefused: false };
  }

  private newElement(note: WjPdfHighlight | WjPdfDrawing | WjPdfTextNote): SVGElement {
    switch (note.kind) {
      case 'highlight':
        return this.newHighlight(note);
      case 'drawing':
        return this.newDrawing(note);
      case 'text':
        return this.newText(note);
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

  private newText({ text, x, y, size, color, rotation }: WjPdfTextNote): SVGElement {
    const element = this.make('text');
    element.setAttribute('transform', towards(rotation, x, y));
    element.style.fill = color;
    element.style.fontSize = `${size}px`;
    linesOf(text).forEach((line, index) => {
      const part = this.add(element, 'tspan');
      part.setAttribute('x', '0');
      part.setAttribute('y', short(size * (1 + LINE_HEIGHT * index)));
      part.textContent = line;
    });
    return element;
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
    const isRefused = pixels > this.freePixels();
    const shown = { note, element, pixels: isRefused ? 0 : pixels, isRefused };
    if (!size || isRefused) {
      add('rect');
      return shown;
    }
    const image = add('image');
    image.setAttribute('preserveAspectRatio', 'none');
    image.addEventListener(
      'error',
      () => {
        shown.pixels = 0;
        image.remove();
        add('rect');
      },
      { once: true },
    );
    image.setAttribute('href', data);
    return shown;
  }

  private freePixels(): number {
    let free = MAX_PAGE_PIXELS;
    for (const { pixels } of this.shown.values()) {
      free -= pixels;
    }
    return free;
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
