import { safeAddress } from './addresses';
import type { TextItem } from './marked-text';
import { MAX_TEXT } from './page-text';

/** What is used of a piece of the text of a page. The file writes it: any number can be wrong. */
export type TextPiece = Pick<TextItem, 'str' | 'hasEOL' | 'transform' | 'width'>;

/** Some letters of a piece. */
export interface TextPart {
  /** The position of the piece in the page. */
  readonly piece: number;
  readonly from: number;
  readonly to: number;
}

/** An address that somebody wrote in the text of a page. */
export interface TextAddress {
  readonly written: string;
  /** As the browser opens it. It was checked like that of any link (D15). */
  readonly href: string;
  readonly parts: readonly TextPart[];
}

const START = /https?:\/\/|mailto:|www\./gi;
/** Before a start, it says that the start is in the middle of a word or of another address. */
const IN_A_WORD = /[\p{L}\p{M}\p{N}_@/.+-]$/u;
/**
 * Blanks, quotes, what is not seen, and the punctuation of Chinese and Japanese, which has no blank
 * after it. Not the single quotes: they are apostrophes too.
 */
const END =
  /[\s<>"«»“”„‹›\x60\u2800\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/gu;
/** After the last letter of a line, it says that the address may go on in the next one. */
const GOES_ON = /[/\-_=&?%#\u2010\u2011]/;
const SOFT_HYPHEN = '\u00AD';
/** With a full stop before it. */
const GOES_ON_AFTER_STOP = /[\p{Ll}\p{N}]/u;
/** At the end of an address, it belongs to the sentence. Of ASCII only some: `/` and `-` do not. */
const PUNCTUATION = /(?:[.,;:!?'*|\\]|(?![\0-\x7F])\p{P})$/u;
/** What a reader does not see, and that takes no place: the letters after it seem to go on. */
const UNSEEN = /(?:\uFEFF|(?!\s)[\u2800\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}])*/uy;
const NOT_BLANK = /\S/g;
const NOT_BLANK_IN_LINE = /[^\S\n]*/y;

const BRACKETS: readonly (readonly [open: string, close: string])[] = [
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
];

/** Of the size of the letters: how far two pieces that touch may be, along the line and across it. */
const MAX_GAP = 0.2;
/** Of the size of the letters: a blank that is wider is between two columns, or two cells of a table. */
const MAX_BLANK = 1;
/** The sine of the angle at which a line is slanted: the area of a link has no slant. */
const MAX_SLANT = 0.05;
/** The smaller of two sizes that count as similar, in parts of the larger one. */
const MIN_RATIO = 0.8;
/** The cosine of the angle between two lines that are turned the same, but for the rounding. */
const SAME_ANGLE = 0.9999;

/** The text of a page, with where each piece begins in it. */
interface PageText {
  readonly text: string;
  readonly starts: readonly number[];
  /** Whether the page has more text than this. */
  readonly isCut: boolean;
}

/**
 * The addresses written in the text of a page (`textLinks`). They are guesses: one that may be only a
 * half, or that a link may not have, is left out. The time grows with the text and not with what it says.
 */
export function addressesIn(pieces: readonly TextPiece[]): TextAddress[] {
  const page = readText(pieces);
  const { text, starts } = page;
  const addresses: TextAddress[] = [];
  let first = 0;
  START.lastIndex = 0;
  for (let match = START.exec(text); match; match = START.exec(text)) {
    const { index } = match;
    // Two, for a letter that takes two.
    if (IN_A_WORD.test(text.slice(Math.max(0, index - 2), index))) {
      continue;
    }
    const end = indexOf(END, text, index);
    // Also one that is refused uses its text up: `https://bank.example@www.evil.example`.
    START.lastIndex = end;
    const written = isWhole(page, end) ? cleaned(text.slice(index, end)) : '';
    const href = addressOf(written);
    while (starts[first + 1] <= index) {
      first++;
    }
    if (href !== null && isStraight(pieces[first])) {
      addresses.push({ written, href, parts: partsOf(page, first, index, index + written.length) });
    }
  }
  return addresses;
}

/** The pieces that touch are joined. A blank is between two others, or an end of line. */
function readText(pieces: readonly TextPiece[]): PageText {
  const texts: string[] = [];
  const starts: number[] = [];
  let length = 0;
  let last: TextPiece | null = null;
  /** The last one that is not a blank. pdf.js fills a wide blank with a piece of its own. */
  let words: TextPiece | null = null;
  const add = (text: string) => {
    texts.push(text);
    length += text.length;
  };
  for (const piece of pieces) {
    if (length >= MAX_TEXT) {
      return { text: texts.join('').slice(0, MAX_TEXT), starts, isCut: true };
    }
    if (piece.str) {
      add(before(piece, last, words));
      last = piece;
      words = piece.str.trim() ? piece : words;
    }
    starts.push(length);
    add(piece.str);
    if (piece.hasEOL) {
      add('\n');
      last = null;
      words = null;
    }
  }
  return { text: texts.join('').slice(0, MAX_TEXT), starts, isCut: length > MAX_TEXT };
}

/** What is before a piece, after the last one of its line and the last one with words. */
function before(piece: TextPiece, last: TextPiece | null, words: TextPiece | null): string {
  const isAfterBlank = words !== last && piece.str.trim();
  if (words && isAfterBlank && between(words, piece) === '\n') {
    return '\n';
  }
  return last ? between(last, piece) : '';
}

/** What is between two pieces: nothing, a blank, or the end of a line. */
function between(one: TextPiece, other: TextPiece): '' | ' ' | '\n' {
  const [a, b, c, d, x, y] = one.transform as number[];
  const [a2, b2, c2, d2, x2, y2] = other.transform as number[];
  const [size, size2] = [Math.hypot(c, d), Math.hypot(c2, d2)];
  const [stretch, stretch2] = [Math.hypot(a, b), Math.hypot(a2, b2)];
  const [cos, sin] = [a / stretch, b / stretch];
  const isTurned = !((a2 * cos + b2 * sin) / stretch2 > SAME_ANGLE);
  const across = (y2 - y) * cos - (x2 - x) * sin;
  // Each one is `false` for what is not a number.
  if (isTurned || !(Math.abs(across) <= size * MAX_GAP)) {
    return '\n';
  }
  const gap = (x2 - x) * cos + (y2 - y) * sin - one.width;
  if (!(Math.abs(gap) <= size * MAX_BLANK)) {
    return '\n';
  }
  const isSimilar = Math.min(size, size2) >= Math.max(size, size2) * MIN_RATIO;
  return isSimilar && Math.abs(gap) < size * MAX_GAP ? '' : ' ';
}

/** Whether its line is level, or turned by quarters. */
function isStraight({ transform }: TextPiece): boolean {
  const [a, b] = (transform as number[]).map(Math.abs);
  return Math.min(a, b) <= Math.hypot(a, b) * MAX_SLANT;
}

/** Where the expression is found first, from a position on. The end of the text when it is not there. */
function indexOf(expression: RegExp, text: string, from: number): number {
  expression.lastIndex = from;
  return expression.exec(text)?.index ?? text.length;
}

/** Whether what ends here does not go on in the next line, as far as somebody can know. */
function isWhole({ text, isCut }: PageText, end: number): boolean {
  UNSEEN.lastIndex = end;
  UNSEEN.exec(text);
  const after = UNSEEN.lastIndex;
  if (after > end && /\S/.test(text.charAt(after))) {
    return false;
  }
  const isHyphen = text[end] === SOFT_HYPHEN;
  NOT_BLANK_IN_LINE.lastIndex = after;
  NOT_BLANK_IN_LINE.exec(text);
  const lineEnd = NOT_BLANK_IN_LINE.lastIndex;
  if (lineEnd < text.length && text[lineEnd] !== '\n') {
    return true;
  }
  const next = indexOf(NOT_BLANK, text, lineEnd);
  if (next === text.length) {
    return !isCut;
  }
  const last = text[end - 1];
  if (last === '.') {
    return !GOES_ON_AFTER_STOP.test(String.fromCodePoint(text.codePointAt(next)!));
  }
  return !isHyphen && !GOES_ON.test(last);
}

/** Without the punctuation of the sentence, and without the brackets around the address. */
function cleaned(address: string): string {
  const open = BRACKETS.map(([one, other]) => countOf(address, one) - countOf(address, other));
  let end = address.length;
  for (;;) {
    const last = address[end - 1];
    const closing = BRACKETS.findIndex(([, close]) => close === last);
    const opening = BRACKETS.findIndex(([one]) => one === last);
    const [mark] = PUNCTUATION.exec(address.slice(Math.max(0, end - 2), end)) ?? [];
    if (closing >= 0 && open[closing] < 0) {
      open[closing]++;
    } else if (opening >= 0) {
      open[opening]--;
    } else if (closing >= 0 || !mark) {
      return address.slice(0, end);
    }
    end -= mark?.length ?? 1;
  }
}

function countOf(text: string, letter: string): number {
  return text.split(letter).length - 1;
}

/** What the browser opens, or `null` when it is not a whole address or a link may not have it. */
function addressOf(written: string): string | null {
  // The browser reads it as a slash: `https://evil.example\@bank.example`.
  if (written.includes('\\')) {
    return null;
  }
  if (/^mailto:/i.test(written)) {
    return /^mailto:[^@?]+@[^@?]/i.test(written) ? safeAddress(written) : null;
  }
  if (!/^www\./i.test(written)) {
    return safeAddress(written);
  }
  const href = safeAddress(`https://${written}`);
  const names = href === null ? [] : new URL(href).hostname.split('.');
  // `www.example` alone is more often the name of something else.
  return names.length > 2 && names.every((name) => name) ? href : null;
}

/** The letters from a position to another one, by their pieces. `first` is the piece where they begin. */
function partsOf({ starts }: PageText, first: number, start: number, end: number): TextPart[] {
  const parts: TextPart[] = [];
  for (let piece = first; starts[piece] < end; piece++) {
    const from = Math.max(start - starts[piece], 0);
    const to = Math.min(end, starts[piece + 1] ?? end) - starts[piece];
    if (to > from) {
      parts.push({ piece, from, to });
    }
  }
  return parts;
}
