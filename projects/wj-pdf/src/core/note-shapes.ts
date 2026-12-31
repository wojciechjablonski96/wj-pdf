import type {
  WjPdfDrawing,
  WjPdfHighlight,
  WjPdfNote,
  WjPdfNoteChange,
  WjPdfTextNote,
} from './note-types';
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

/** Only the browser knows how wide the letters are: without `measured` it is about that. */
function textBox({ x, y, size, text, rotation }: WjPdfTextNote, measured?: number): NoteBox {
  const lines = linesOf(text);
  const longest = lines.reduce((most, line) => Math.max(most, line.length), 0);
  const width = measured ?? longest * size * LETTER_WIDTH;
  const height = lines.length * size * LINE_HEIGHT;
  const [right, up] = rightOf(rotation);
  return boxAround([[x, y, x + right * width + up * height, y + up * width - right * height]]);
}

/** Where a note is on its page. `textWidth` is that of its longest line, when it is known. */
export function boxOf(note: WjPdfNote, textWidth?: number): NoteBox {
  switch (note.kind) {
    case 'highlight':
      return highlightBox(note);
    case 'drawing':
      return drawingBox(note);
    case 'text':
      return textBox(note, textWidth);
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

/** From a point to a piece of a line, which may be a dot. */
function distanceTo(x: number, y: number, [ax, ay, bx, by]: readonly number[]): number {
  const [across, up] = [bx - ax, by - ay];
  const square = across * across + up * up;
  const along = square ? partOf((x - ax) * across + (y - ay) * up, square) : 0;
  return Math.hypot(x - ax - along * across, y - ay - along * up);
}

function isOnLine(line: readonly number[], x: number, y: number, near: number): boolean {
  const last = line.length - 2;
  for (let at = 0; at <= last; at += 2) {
    const next = Math.min(at + 2, last);
    if (distanceTo(x, y, [line[at], line[at + 1], line[next], line[next + 1]]) <= near) return true;
  }
  return false;
}

/** The four corners are in the order of the file: the left ones, or the right ones, one after the other. */
function isInQuad([ax, ay, bx, by, cx, cy, dx, dy]: readonly number[], x: number, y: number) {
  const sides = [
    [ax, ay, bx, by],
    [bx, by, dx, dy],
    [dx, dy, cx, cy],
    [cx, cy, ax, ay],
  ];
  // Inside, a line towards the right crosses the sides an odd number of times.
  const crossed = sides.filter(
    ([x1, y1, x2, y2]) => y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1),
  );
  return crossed.length % 2 === 1;
}

/** Whether a note is at a place of its page, or as `near` as that. A highlight is only where it is. */
export function isNoteAt(
  note: WjPdfNote,
  x: number,
  y: number,
  near: number,
  textWidth?: number,
): boolean {
  if (note.kind === 'highlight') return note.quads.some((quad) => isInQuad(quad, x, y));
  const { left, bottom, right, top } = boxOf(note, textWidth);
  const isInBox = x >= left - near && x <= right + near && y >= bottom - near && y <= top + near;
  if (note.kind !== 'drawing' || !isInBox) return isInBox;
  return note.lines.some((line) => isOnLine(line, x, y, note.thickness / 2 + near));
}

/** Enough for any screen, and short in the data of the app. */
const rounded = (value: number) => Math.round(value * 100) / 100;

/** How far to go from here to stay between the two, or not to go farther out of them. */
function stepIn(here: number, step: number, from: number, to: number): number {
  const there = Math.min(Math.max(to, here), Math.max(Math.min(from, here), here + step));
  return rounded(there - here);
}

/**
 * A note moved by this much. Its middle stays on the page, `[left, bottom, right, top]`: out of it nobody
 * could take it back. `null` when it does not move, as a highlight, which belongs to its words.
 */
export function movedBy(
  note: WjPdfNote,
  right: number,
  up: number,
  page: readonly number[],
  textWidth?: number,
): WjPdfNoteChange | null {
  if (note.kind === 'highlight') return null;
  const box = boxOf(note, textWidth);
  const [x, y] = [(box.left + box.right) / 2, (box.bottom + box.top) / 2];
  const across = stepIn(x, right, page[0], page[2]);
  const upwards = stepIn(y, up, page[1], page[3]);
  if (!across && !upwards) return null;
  if (note.kind !== 'drawing') {
    return { x: rounded(note.x + across), y: rounded(note.y + upwards) };
  }
  const moved = (value: number, at: number) => rounded(value + (at % 2 ? upwards : across));
  return { lines: note.lines.map((line) => line.map((value, at) => moved(value, at))) };
}
