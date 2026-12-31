import { savedLayer, savedNote } from '../../testing/note-samples';
import { checkLayer, checkNote, isName, weightOf } from './note-check';
import type { WjPdfNote } from './note-types';

const KINDS = ['highlight', 'text', 'drawing', 'picture'] as const;
const ANYTHING = [undefined, null, NaN, Infinity, -1e9, '', 'x', true, {}, [], [[]], () => 1];
const PNG = 'data:image/png;base64,';

const check = (kind: (typeof KINDS)[number], members: object = {}) =>
  checkNote(savedNote(kind, members), 3);

describe('checkNote', () => {
  it.each(KINDS)('takes a good note as it is: %s', (kind) => {
    expect(check(kind)).toEqual(savedNote(kind));
  });

  it.each(KINDS)('gives plain, frozen data: %s', (kind) => {
    const note = check(kind);
    expect(Object.isFrozen(note)).toBe(true);
    expect(JSON.parse(JSON.stringify(note))).toEqual(note);
  });

  it('freezes also the places', () => {
    const note = check('drawing') as Extract<WjPdfNote, { kind: 'drawing' }>;
    expect([note.lines, note.lines[0]].every(Object.isFrozen)).toBe(true);
  });

  it.each(ANYTHING)('refuses what is not a note: %s', (value) => {
    expect(checkNote(value, 3)).toBeNull();
  });

  it.each(['square', '__proto__', 'constructor', 'toString', 1, null])(
    'refuses another kind: %s',
    (kind) => {
      expect(checkNote({ ...savedNote(), kind }, 3)).toBeNull();
    },
  );

  it.each(KINDS)('refuses a note with a member that is missing: %s', (kind) => {
    for (const name of Object.keys(savedNote(kind))) {
      expect([name, check(kind, { [name]: undefined })]).toEqual([name, null]);
    }
  });

  it('copies only the members it knows', () => {
    expect(check('text', { onclick: 'alert(1)', quads: [[1]] })).toEqual(savedNote('text'));
  });

  it('takes a wrong member that a note may do without as a mistake, and an empty one as none', () => {
    expect(check('text', { comment: 7 })).toBeNull();
    expect(check('text', { comment: null, author: undefined })).toEqual(savedNote('text'));
    expect(check('picture', { alt: 'A cat', comment: 'c', author: 'a' })).toMatchObject({
      alt: 'A cat',
      comment: 'c',
      author: 'a',
    });
  });

  it.each([
    ['text', 'page', [0, 4, 1.5, '1']],
    ['text', 'id', ['', ' ', 'x'.repeat(101), 1]],
    ['text', 'color', ['red', '#fff', '#12345g', '#1234567', 'url(#a)', '#000000;x']],
    ['text', 'size', [3.9, 200.1, '14']],
    ['text', 'rotation', [45, 360, '90']],
    ['text', 'text', ['', ' \n', 'x'.repeat(10_001)]],
    ['text', 'x', [1e7, '1', NaN]],
    ['text', 'comment', ['x'.repeat(10_001)]],
    ['text', 'author', ['x'.repeat(201)]],
    ['text', 'created', ['yesterday', 5, 'x'.repeat(101)]],
    ['highlight', 'opacity', [0, 0.04, 1.01]],
    ['highlight', 'quads', [[], [[1, 2]], [Array(8)], 'x', [[1, 2, 3, 4, 5, 6, 7, '8']]]],
    ['highlight', 'quads', [Array(2001).fill([1, 2, 3, 4, 5, 6, 7, 8])]],
    ['drawing', 'thickness', [0.2, 101]],
    ['drawing', 'lines', [[], [[]], [[1]], [[1, 2, 3]], [{ length: 2 }], [Array(200_002).fill(1)]]],
    ['drawing', 'lines', [Array(1001).fill(Array(200).fill(1))]],
    ['picture', 'width', [0, -1, 0.001]],
    ['picture', 'data', ['', PNG, 'https://example.com/a.png', 'data:image/svg+xml;base64,AAAA']],
    ['picture', 'data', [`${PNG}AA AA`, `${PNG}AA"onload="x`, `x${PNG}AAAA`]],
    ['picture', 'data', [PNG + 'A'.repeat(10_000_000)]],
  ] as const)('refuses a wrong value: %s, %s', (kind, name, values) => {
    for (const value of values as readonly unknown[]) {
      expect(check(kind, { [name]: value })).toBeNull();
    }
  });

  it('writes the values in one way', () => {
    const note = check('text', {
      color: '#AABBCC',
      x: 1.23456,
      y: -0.001,
      created: '2026-12-31T11:00:00+01:00',
    });
    expect(note).toMatchObject({ color: '#aabbcc', x: 1.23, created: '2026-12-31T10:00:00.000Z' });
    expect(Object.is((note as { y?: number }).y, 0)).toBe(true);
  });

  it.each(KINDS)('takes again what it gave: %s', (kind) => {
    const note = check(kind, { x: 1.005, y: 2.675, opacity: 0.0451, thickness: 0.2451 });
    expect(checkNote(note, 3)).toEqual(note);
  });
});

describe('checkLayer', () => {
  it('takes a good layer', () => {
    expect(checkLayer({ ...savedLayer(), color: 'red' })).toEqual(savedLayer());
  });

  it.each([
    ['id', ['', 5]],
    ['name', ['', '  ', 'x'.repeat(201)]],
    ['visible', [1, 'true', null]],
    ['access', ['closed', null, 'constructor']],
  ])('refuses a wrong %s', (name, values) => {
    for (const value of values) {
      expect(checkLayer({ ...savedLayer(), [name]: value })).toBeNull();
    }
    expect(checkLayer(null)).toBeNull();
  });

  it('knows a name', () => {
    expect([isName('Notes'), isName(''), isName(undefined)]).toEqual([true, false, false]);
  });
});

describe('weightOf', () => {
  it.each([
    ['highlight', { characters: 5 + 2, numbers: 8 }],
    ['text', { characters: 5 + 2, numbers: 0 }],
    ['drawing', { characters: 2, numbers: 4 }],
    ['picture', { characters: 34 + 3 + 2, numbers: 0 }],
  ] as const)('counts the characters and the numbers: %s', (kind, weight) => {
    const members = { comment: 'ab', ...(kind === 'picture' && { alt: 'cat' }) };
    expect(weightOf(check(kind, members) as WjPdfNote)).toEqual(weight);
  });
});
