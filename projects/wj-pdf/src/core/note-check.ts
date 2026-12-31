import type { WjPdfNote, WjPdfNoteCommon, WjPdfNoteLayer } from './note-types';

/** The checked value, or `undefined` for one that is wrong. */
type Check = (value: unknown) => unknown;

interface Field {
  readonly check: Check;
  readonly isOptional?: boolean;
}

type Fields<Name extends string = string> = Readonly<Record<Name, Field>>;

/** The members of one kind of note, without those that every note has. */
type OwnName<Kind extends WjPdfNote['kind']> = Exclude<
  keyof Extract<WjPdfNote, { readonly kind: Kind }> & string,
  keyof WjPdfNoteCommon | 'kind'
>;

/** How much of a kind of data there may be in one document. */
export interface Weight {
  /** In the texts and the pictures. */
  readonly characters: number;
  /** In the lines and the corners. */
  readonly numbers: number;
}

export const MAX_LAYERS = 100;
export const MAX_NOTES = 20_000;
/** All the notes together. */
export const MAX_WEIGHT: Weight = { characters: 100_000_000, numbers: 5_000_000 };

const MAX_ID = 100;
export const MAX_NAME = 200;
export const MAX_TEXT = 10_000;
export const MAX_PICTURE = 10_000_000;
const MAX_QUADS = 2_000;
/** In one drawing. */
const MAX_NUMBERS = 200_000;
/** The largest place, in points: farther than any page goes. */
const FAR = 1_000_000;

const COLOR = /^#[0-9a-f]{6}$/i;
/** Only pictures without scripts and without addresses, inside the note itself. */
const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,/;
/** One wrong character, and not all the good ones: a long picture would fill the memory of the search. */
const NOT_BASE64 = /[^A-Za-z0-9+/=]/;
/** `Date.parse()` alone would guess a date in almost any text. */
const DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;

/** Two decimals are enough for the eye, and what pdf.js writes. Adding 0 takes the sign away from it. */
const rounded = (value: number) => Math.round(value * 100) / 100 + 0;

const number =
  (min: number, max: number): Check =>
  (value) => {
    const result = typeof value === 'number' ? rounded(value) : Number.NaN;
    return result >= min && result <= max ? result : undefined;
  };

const string =
  (max: number, isBlank = false): Check =>
  (value) =>
    typeof value === 'string' && value.length <= max && (isBlank || value.trim() !== '')
      ? value
      : undefined;

const oneOf =
  (...values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value) ? value : undefined;

const color: Check = (value) =>
  typeof value === 'string' && COLOR.test(value) ? value.toLowerCase() : undefined;

const picture: Check = (value) => {
  if (typeof value !== 'string' || value.length > MAX_PICTURE) return undefined;
  const start = PICTURE.exec(value)?.[0].length ?? value.length;
  return start < value.length && !NOT_BASE64.test(value.slice(start)) ? value : undefined;
};

const date: Check = (value) => {
  const isDate = typeof value === 'string' && value.length <= MAX_ID && DATE.test(value);
  const time = isDate ? Date.parse(value) : Number.NaN;
  const result = Number.isNaN(time) ? '' : new Date(time).toISOString();
  // The last hours of the year 9999 may be in the next one elsewhere, which is written in another way.
  return DATE.test(result) ? result : undefined;
};

/** From the least to the most, in points: of the letters of a text, and of the pen of a drawing. */
export const SIZES = [4, 200] as const;
export const THICKNESSES = [0.25, 100] as const;
/** Of a picture. */
export const MIN_SIDE = 0.01;

const place = number(-FAR, FAR);
const side = number(MIN_SIDE, FAR);

/** A list of lists of places, where `isGood` says how many numbers each may have. */
const places =
  (max: number, isGood: (length: number) => boolean): Check =>
  (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > max) return undefined;
    const lists: (readonly number[])[] = [];
    let left = MAX_NUMBERS;
    // Copies, because a list that is not from JSON may give its values in its own way, without an end.
    for (const list of value.slice() as readonly unknown[][]) {
      const length = Array.isArray(list) ? list.length : 0;
      left -= length;
      if (left < 0 || !isGood(length)) return undefined;
      // `Array.from`, because `map` leaves the holes of an array.
      const numbers = Array.from(list.slice(), place);
      if (numbers.includes(undefined)) return undefined;
      lists.push(Object.freeze(numbers as number[]));
    }
    return Object.freeze(lists);
  };

const text = string(MAX_TEXT);
const anyText = string(MAX_TEXT, true);
const id = string(MAX_ID);
const opacity = number(0.05, 1);
const rotation = oneOf(0, 90, 180, 270);

const KINDS: { readonly [Kind in WjPdfNote['kind']]: Fields<OwnName<Kind>> } = {
  highlight: {
    color: { check: color },
    opacity: { check: opacity },
    quads: { check: places(MAX_QUADS, (length) => length === 8) },
    text: { check: anyText },
  },
  text: {
    color: { check: color },
    x: { check: place },
    y: { check: place },
    size: { check: number(...SIZES) },
    rotation: { check: rotation },
    text: { check: text },
  },
  drawing: {
    color: { check: color },
    opacity: { check: opacity },
    thickness: { check: number(...THICKNESSES) },
    lines: { check: places(MAX_NUMBERS, (length) => length > 0 && length % 2 === 0) },
  },
  picture: {
    x: { check: place },
    y: { check: place },
    width: { check: side },
    height: { check: side },
    rotation: { check: rotation },
    data: { check: picture },
    alt: { check: anyText, isOptional: true },
  },
};

const LAYER: Fields<keyof WjPdfNoteLayer> = {
  id: { check: id },
  name: { check: string(MAX_NAME) },
  visible: { check: oneOf(true, false) },
  access: { check: oneOf('open', 'locked', 'fixed') },
};

const commonFields = (pages: number): Fields<keyof WjPdfNoteCommon> => ({
  id: { check: id },
  layer: { check: id },
  page: {
    check: (value) =>
      Number.isInteger(value) && (value as number) >= 1 && (value as number) <= pages
        ? value
        : undefined,
  },
  comment: { check: anyText, isOptional: true },
  author: { check: string(MAX_NAME, true), isOptional: true },
  created: { check: date },
  changed: { check: date },
});

export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

/** Whether a name can be given to a layer. */
export function isName(value: unknown): boolean {
  return LAYER.name.check(value) !== undefined;
}

/** The checked value of a member that belongs to one kind of note, or `undefined`. */
export function checkMember(kind: WjPdfNote['kind'], name: string, value: unknown): unknown {
  return (KINDS[kind] as Fields)[name].check(value);
}

/** A new, frozen object with these members only, or `null` when one is wrong. */
function checked(value: unknown, fields: Fields): object | null {
  if (!isRecord(value)) return null;
  const result: Record<string, unknown> = {};
  for (const [name, { check, isOptional }] of Object.entries(fields)) {
    const given = value[name];
    if (isOptional && (given === undefined || given === null)) continue;
    const good = check(given);
    if (good === undefined) return null;
    result[name] = good;
  }
  return Object.freeze(result);
}

/** The note, for a document with so many pages. `null` when something in it is wrong. */
export function checkNote(value: unknown, pages: number): WjPdfNote | null {
  const kind = isRecord(value) ? value['kind'] : null;
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) return null;
  const fields = { kind: { check: oneOf(kind) }, ...commonFields(pages) };
  return checked(value, { ...fields, ...KINDS[kind as WjPdfNote['kind']] }) as WjPdfNote | null;
}

export function checkLayer(value: unknown): WjPdfNoteLayer | null {
  return checked(value, LAYER) as WjPdfNoteLayer | null;
}

const lengthOf = (lists: readonly (readonly number[])[]) =>
  lists.reduce((sum, list) => sum + list.length, 0);

export function weightOf(note: WjPdfNote): Weight {
  let characters = (note.comment ?? '').length;
  let numbers = 0;
  if (note.kind === 'highlight') numbers = lengthOf(note.quads);
  if (note.kind === 'drawing') numbers = lengthOf(note.lines);
  if (note.kind === 'highlight' || note.kind === 'text') characters += note.text.length;
  if (note.kind === 'picture') characters += note.data.length + (note.alt ?? '').length;
  return { characters, numbers };
}
