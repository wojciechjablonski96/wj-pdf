import { NEW, savedNote } from '../../testing/note-samples';
import { boxOf } from './note-shapes';
import { changeOf, moveBy, shiftedBox, sizeBy } from './note-shift';
import type { WjPdfNote } from './note-types';

const PAGE = [0, 0, 600, 800];

const note = (kind: keyof typeof NEW, members: object = {}) =>
  savedNote(kind, members) as WjPdfNote;

function movedBy(moving: WjPdfNote, right: number, up: number) {
  const shift = moveBy(moving, right, up, PAGE);
  return shift && changeOf(moving, shift);
}

function sizedBy(sized: WjPdfNote, scale: number, fixed: number[], textWidth?: number) {
  const shift = sizeBy(sized, scale, fixed, PAGE, textWidth);
  return shift && changeOf(sized, shift);
}

describe('movedBy', () => {
  it('moves all of a note, with short numbers', () => {
    expect(movedBy(note('picture', { x: 10.1, y: 20 }), 0.2, -1)).toEqual({ x: 10.3, y: 19 });
    const lines = [
      [10, 20, 30, 40],
      [5, 6],
    ];
    expect(movedBy(note('drawing', { lines }), 1, 2)).toEqual({
      lines: [
        [11, 22, 31, 42],
        [6, 8],
      ],
    });
  });

  it('keeps its middle on the page', () => {
    const picture = note('picture', { x: 500, y: 0, width: 100, height: 100 });
    expect(movedBy(picture, 900, -900)).toEqual({ x: 550, y: -50 });
    expect(movedBy(note('picture', { x: 550, y: 9, width: 100 }), 5, 0)).toBeNull();
  });

  it('only comes back, one step at a time, when it is outside', () => {
    const outside = note('picture', { x: 640, y: 10, width: 100, height: 100 });
    expect(movedBy(outside, 0, 1)).toEqual({ x: 640, y: 11 });
    expect(movedBy(outside, 1, 0)).toBeNull();
    expect(movedBy(outside, -1, 0)).toEqual({ x: 639, y: 10 });
  });

  it('leaves a highlight on its words', () => {
    expect(movedBy(note('highlight'), 5, 5)).toBeNull();
    expect(changeOf(note('highlight'), { scale: 2, right: 0, up: 0 })).toBeNull();
  });
});

describe('sizeBy', () => {
  it('makes all of a note larger, from the place that stays', () => {
    const picture = note('picture', { x: 100, y: 200, width: 60, height: 40 });
    expect(sizedBy(picture, 1.5, [100, 200])).toEqual({ x: 100, y: 200, width: 90, height: 60 });
    expect(sizedBy(picture, 0.5, [160, 240])).toEqual({ x: 130, y: 220, width: 30, height: 20 });
    const drawing = note('drawing', { lines: [[10, 20, 30, 40]], thickness: 2 });
    expect(sizedBy(drawing, 2, [10, 20])).toEqual({ lines: [[10, 20, 50, 60]], thickness: 4 });
    expect(sizedBy(note('text', { x: 50, y: 300, size: 12 }), 2, [50, 280])).toEqual({
      x: 50,
      y: 320,
      size: 24,
    });
  });

  it('stays in what the data allows, and large enough to be taken', () => {
    const at = [100, 200];
    const text = note('text', { x: 100, y: 200, size: 10, text: 'some words' });
    // About 60 points wide: its middle is at the side of the page.
    expect(sizedBy(text, 100, at)).toMatchObject({ size: 166.67 });
    expect(sizedBy(note('text', { ...text, text: 'i' }), 100, at)).toMatchObject({ size: 200 });
    expect(sizedBy(text, -3, at)).toMatchObject({ size: 4 });
    const drawing = (thickness: number) =>
      note('drawing', { lines: [[100, 200, 140, 200]], thickness });
    expect(sizedBy(drawing(50), 9, at)).toMatchObject({ thickness: 100 });
    expect(sizedBy(drawing(0.5), 0, at)).toMatchObject({ thickness: 0.25 });
    const picture = note('picture', { x: 100, y: 200, width: 80, height: 40 });
    expect(sizedBy(picture, 0, at)).toMatchObject({ width: 8, height: 4 });
  });

  it('keeps its middle on the page, also when it goes to the left and down', () => {
    const picture = note('picture', { x: 100, y: 200, width: 100, height: 40 });
    expect(sizedBy(picture, 99, [100, 200])).toMatchObject({ x: 100, width: 1000 });
    expect(sizedBy(picture, 99, [200, 240])).toMatchObject({ x: -200, width: 400 });
  });

  it('keeps its middle on the page when it gets smaller towards a corner out of it', () => {
    const left = note('picture', { x: -40, y: 200, width: 100, height: 100 });
    expect(sizedBy(left, 0.1, [-40, 200])).toMatchObject({ x: -40, width: 80 });
    expect(sizedBy(left, 0.1, [60, 200])).toMatchObject({ x: 50, width: 10 });
    const top = note('picture', { x: 100, y: 740, width: 100, height: 100 });
    expect(sizedBy(top, 0.1, [100, 840])).toMatchObject({ y: 760, height: 80 });
  });

  it('never makes a side of nothing', () => {
    const thin = note('picture', { x: 100, y: 200, width: 100, height: 0.02 });
    expect(sizedBy(thin, 0.1, [100, 200])).toMatchObject({ width: 10, height: 0.01 });
  });

  it('leaves as it is a note that is already too small or outside', () => {
    const tiny = note('picture', { x: 100, y: 200, width: 4, height: 4 });
    expect(sizedBy(tiny, 0.5, [100, 200])).toBeNull();
    const outside = note('picture', { x: 590, y: 200, width: 100, height: 100 });
    expect(sizedBy(outside, 2, [590, 200])).toBeNull();
    expect(sizedBy(outside, 0.5, [590, 200])).toMatchObject({ x: 590, width: 50 });
    expect(sizeBy(note('highlight'), 2, [0, 0], PAGE)).toBeNull();
  });
});

describe('shiftedBox', () => {
  it('is that of the note after the change', () => {
    const drawing = note('drawing', { lines: [[100, 200, 140, 230]], thickness: 4 });
    const shift = sizeBy(drawing, 2, [98, 198], PAGE)!;
    const changed = { ...drawing, ...changeOf(drawing, shift) } as WjPdfNote;
    expect(shiftedBox(boxOf(drawing), shift)).toEqual(boxOf(changed));
  });
});
