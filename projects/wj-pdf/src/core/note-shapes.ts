import type { WjPdfDrawing, WjPdfHighlight, WjPdfNote, WjPdfTextNote } from './note-types';
import type { PagePart } from './page-text';

/** A box in the units of the file, upwards. */
export interface NoteBox {
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
}

/** What is needed of a `PageViewport`. */
interface Viewport {
  readonly width: number;
  readonly height: number;
  convertToViewportPoint(x: number, y: number): number[];
}

/** From a line of text to the next one, for letters of size 1. */
export const LINE_HEIGHT = 1.35;
/** How wide a letter is, more or less, for letters of size 1. */
const LETTER_WIDTH = 0.6;

/** Only what the writer wrote makes a line end. */
export function linesOf(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

/**
 * Where the reader's right is in the file, when the page is turned clockwise by this. Their down is the
 * same, turned once more: `[y, -x]`.
 */
export function rightOf(rotation: number): readonly [number, number] {
  const turns = rotation / 90;
  return [[1, 0, -1, 0][turns], [0, 1, 0, -1][turns]];
}

/** The box of places that are `x` and `y` in turn. There may be too many for `Math.min(...all)`. */
export function boxAround(lists: readonly (readonly number[])[], more = 0): NoteBox {
  let [left, bottom, right, top] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const list of lists) {
    for (let at = 0; at < list.length; at += 2) {
      left = Math.min(left, list[at]);
      right = Math.max(right, list[at]);
      bottom = Math.min(bottom, list[at + 1]);
      top = Math.max(top, list[at + 1]);
    }
  }
  return { left: left - more, bottom: bottom - more, right: right + more, top: top + more };
}

const highlightBox = ({ quads }: WjPdfHighlight) => boxAround(quads);
const drawingBox = ({ lines, thickness }: WjPdfDrawing) => boxAround(lines, thickness / 2);

/** About: only the browser knows how wide the letters are. */
function textBox({ x, y, size, text, rotation }: WjPdfTextNote): NoteBox {
  const lines = linesOf(text);
  const longest = lines.reduce((most, line) => Math.max(most, line.length), 0);
  const width = longest * size * LETTER_WIDTH;
  const height = lines.length * size * LINE_HEIGHT;
  const [right, up] = rightOf(rotation);
  return boxAround([[x, y, x + right * width + up * height, y + up * width - right * height]]);
}

/** Where a note is on its page. */
export function boxOf(note: WjPdfNote): NoteBox {
  switch (note.kind) {
    case 'highlight':
      return highlightBox(note);
    case 'drawing':
      return drawingBox(note);
    case 'text':
      return textBox(note);
    case 'picture': {
      const { x, y, width, height } = note;
      return { left: x, bottom: y, right: x + width, top: y + height };
    }
  }
}

/** Top left, top right, bottom left, bottom right. */
export function cornersOf({ left, bottom, right, top }: NoteBox): [number, number][] {
  return [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ];
}

const partOf = (value: number, all: number) => Math.min(1, Math.max(0, value / all));

/** Where a note is on its page, as the reader sees it. `null` when the page gives no numbers. */
export function partOfNote(note: WjPdfNote, viewport: Viewport): PagePart | null {
  const { width, height } = viewport;
  const points = cornersOf(boxOf(note)).map(([x, y]) => viewport.convertToViewportPoint(x, y));
  const { left, bottom, right, top } = boxAround(points);
  const part = {
    left: partOf(left, width),
    right: partOf(right, width),
    // Here the places go down.
    top: partOf(bottom, height),
    bottom: partOf(top, height),
  };
  return Object.values(part).every(Number.isFinite) ? part : null;
}
