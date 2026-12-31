import { NEW, savedNote } from '../../testing/note-samples';
import { boxOf, cornersOf, partOfNote } from './note-shapes';
import type { WjPdfNote } from './note-types';

const note = (kind: keyof typeof NEW, members: object = {}) =>
  savedNote(kind, members) as WjPdfNote;
/** Upright, 600 by 800 points, at a zoom of 1 for each point. */
const VIEWPORT = {
  width: 600,
  height: 800,
  convertToViewportPoint: (x: number, y: number) => [x, 800 - y],
};

describe('boxOf', () => {
  it('a highlight has the box of all its lines', () => {
    const quads = [
      [10, 720, 110, 720, 10, 700, 110, 700],
      [5, 690, 60, 690, 5, 670, 60, 670],
    ];
    expect(boxOf(note('highlight', { quads }))).toEqual({
      left: 5,
      bottom: 670,
      right: 110,
      top: 720,
    });
  });

  it('a drawing has the box of its points, and of its pen', () => {
    const lines = [
      [10, 20, 30, 40],
      [50, 5],
    ];
    expect(boxOf(note('drawing', { lines, thickness: 4 }))).toEqual({
      left: 8,
      bottom: 3,
      right: 52,
      top: 42,
    });
  });

  it('a drawing may have more points than a function takes arguments', () => {
    const lines = [Array.from({ length: 200_000 }, (_, index) => index % 500)];
    expect(boxOf(note('drawing', { lines, thickness: 2 }))).toEqual({
      left: -1,
      bottom: 0,
      right: 499,
      top: 500,
    });
  });

  it('a picture has its box in the file, whatever its turn', () => {
    const members = { x: 10, y: 20, width: 30, height: 40, rotation: 90 };
    expect(boxOf(note('picture', members))).toEqual({ left: 10, bottom: 20, right: 40, top: 60 });
  });

  it.each([
    [0, { left: 100, bottom: 473, right: 130, top: 500 }],
    [90, { left: 100, bottom: 500, right: 127, top: 530 }],
    [180, { left: 70, bottom: 500, right: 100, top: 527 }],
    [270, { left: 73, bottom: 470, right: 100, top: 500 }],
  ])('a text written on a page turned by %i goes from its first corner', (rotation, box) => {
    const members = { x: 100, y: 500, size: 10, text: 'Hello\nyou', rotation };
    const found = boxOf(note('text', members));
    for (const side of ['left', 'bottom', 'right', 'top'] as const) {
      expect(found[side]).toBeCloseTo(box[side], 5);
    }
  });
});

it('cornersOf gives the corners of a box', () => {
  expect(cornersOf({ left: 1, bottom: 2, right: 3, top: 4 })).toEqual([
    [1, 4],
    [3, 4],
    [1, 2],
    [3, 2],
  ]);
});

describe('partOfNote', () => {
  it('says where a note is, in parts of the page', () => {
    const picture = note('picture', { x: 150, y: 200, width: 300, height: 400 });
    expect(partOfNote(picture, VIEWPORT)).toEqual({
      left: 0.25,
      right: 0.75,
      top: 0.25,
      bottom: 0.75,
    });
  });

  it('stays in the page', () => {
    const picture = note('picture', { x: -100, y: 600, width: 400, height: 900 });
    expect(partOfNote(picture, VIEWPORT)).toEqual({ left: 0, right: 0.5, top: 0, bottom: 0.25 });
  });

  it('says nothing for a page whose places are not numbers', () => {
    const viewport = { ...VIEWPORT, convertToViewportPoint: () => [Number.NaN, 0] };
    expect(partOfNote(note('text'), viewport)).toBeNull();
  });
});
