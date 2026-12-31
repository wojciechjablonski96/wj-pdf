import { MIN_SIDE, SIZES, THICKNESSES } from './note-check';
import { boxOf, type NoteBox } from './note-shapes';
import type { WjPdfNote, WjPdfNoteChange } from './note-types';

/** Where each place of a note goes: `x * scale + right` and `y * scale + up`, in the units of the file. */
export interface NoteShift {
  readonly scale: number;
  readonly right: number;
  readonly up: number;
}

/** The longest side of a note that is made smaller, in points: less could not be taken any more. */
const SMALLEST = 8;

/** Enough for any screen, and short in the data of the app. */
const rounded = (value: number) => Math.round(value * 100) / 100;

/** Of a picture, which can be very thin. */
const sideOf = (side: number) => Math.max(MIN_SIDE, rounded(side));

const middleOf = ({ left, bottom, right, top }: NoteBox) => [
  (left + right) / 2,
  (bottom + top) / 2,
];

/** How far to go from here to stay between the two, or not to go farther out of them. */
function stepIn(here: number, step: number, from: number, to: number): number {
  const there = Math.min(Math.max(to, here), Math.max(Math.min(from, here), here + step));
  return rounded(there - here);
}

/**
 * How to move a note by this much. Its middle stays on the page, `[left, bottom, right, top]`: out of it
 * nobody could take it back. `null` when it does not move, as a highlight, which belongs to its words.
 */
export function moveBy(
  note: WjPdfNote,
  right: number,
  up: number,
  page: readonly number[],
  textWidth?: number,
): NoteShift | null {
  if (note.kind === 'highlight') return null;
  const [x, y] = middleOf(boxOf(note, textWidth));
  const shift = {
    scale: 1,
    right: stepIn(x, right, page[0], page[2]),
    up: stepIn(y, up, page[1], page[3]),
  };
  return shift.right || shift.up ? shift : null;
}

/** From how many times to how many times as large a note may be, for its middle to be between the two. */
function timesWithin(middle: number, fixed: number, from: number, to: number): number[] {
  const way = middle - fixed;
  const times = [(from - fixed) / way, (to - fixed) / way];
  return way ? times.sort((one, other) => one - other) : [0, Infinity];
}

/**
 * How to make a note this many times larger, while the place `fixed` stays where it is. All of it grows:
 * the letters of a text, the pen of a drawing. `null` when nothing changes.
 */
export function sizeBy(
  note: WjPdfNote,
  scale: number,
  fixed: readonly number[],
  page: readonly number[],
  textWidth?: number,
): NoteShift | null {
  if (note.kind === 'highlight') return null;
  const box = boxOf(note, textWidth);
  const [x, y] = middleOf(box);
  const across = timesWithin(x, fixed[0], page[0], page[2]);
  const upwards = timesWithin(y, fixed[1], page[1], page[3]);
  const side = Math.max(box.right - box.left, box.top - box.bottom);
  // Also the least: the corner that stays can be out of the page, and the middle would go to it.
  const least = [SMALLEST / side, across[0], upwards[0]];
  const most = [across[1], upwards[1]];
  if (note.kind === 'text') {
    least.push(SIZES[0] / note.size);
    most.push(SIZES[1] / note.size);
  } else if (note.kind === 'drawing') {
    least.push(THICKNESSES[0] / note.thickness);
    most.push(THICKNESSES[1] / note.thickness);
  }
  // One that is already smaller, or outside, stays as it is.
  const by = Math.min(
    Math.max(1, Math.min(...most)),
    Math.max(Math.min(1, Math.max(...least)), scale),
  );
  return by === 1 ? null : { scale: by, right: fixed[0] * (1 - by), up: fixed[1] * (1 - by) };
}

/** What changes in a note that is moved, or made larger. */
export function changeOf(note: WjPdfNote, { scale, right, up }: NoteShift): WjPdfNoteChange | null {
  const across = (x: number) => rounded(x * scale + right);
  const upwards = (y: number) => rounded(y * scale + up);
  switch (note.kind) {
    case 'highlight':
      return null;
    case 'drawing': {
      const lines = note.lines.map((line) =>
        line.map((value, at) => (at % 2 ? upwards(value) : across(value))),
      );
      return scale === 1 ? { lines } : { lines, thickness: rounded(note.thickness * scale) };
    }
    case 'text': {
      const place = { x: across(note.x), y: upwards(note.y) };
      return scale === 1 ? place : { ...place, size: rounded(note.size * scale) };
    }
    case 'picture': {
      const place = { x: across(note.x), y: upwards(note.y) };
      const { width, height } = note;
      return scale === 1
        ? place
        : { ...place, width: sideOf(width * scale), height: sideOf(height * scale) };
    }
  }
}

/** The box of a note that is moved, or made larger. */
export function shiftedBox(box: NoteBox, { scale, right, up }: NoteShift): NoteBox {
  return {
    left: box.left * scale + right,
    right: box.right * scale + right,
    bottom: box.bottom * scale + up,
    top: box.top * scale + up,
  };
}
