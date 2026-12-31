import { shortText } from './addresses';

/**
 * Letters that nobody sees, or that change the order of the others. Those that join letters, or choose
 * their shape, stay: some languages are written with them.
 */
const UNSEEN =
  /(?!\u200C|\u200D|[\u180B-\u180D\u180F\uFE00-\uFE0F\u{E0100}-\u{E01EF}])[\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;

/** Those of Braille without dots. They are no white space, and many of them can hide what comes after. */
const BLANKS = /\u2800+/g;

/** A name written in a file, as the reader sees it: on one line, and not longer than the limit. */
export function safeName(name: unknown, limit: number): string {
  return shortText(shortText(name, limit).replace(UNSEEN, '').replace(BLANKS, ' '), limit);
}

/** In letters, as in the folders of most systems. */
const MAX_FILE_NAME = 255;
/** What stays of the end of a longer one: it says what the file is. */
const END = 55;

/**
 * The name of a file, as a document writes it, without its folders. Empty when nothing of it is left.
 * One that is too long is cut in the middle, and it is seen: its end must not be hidden.
 */
export function safeFileName(name: unknown): string {
  const seen = safeName(name, Number.POSITIVE_INFINITY);
  const own = seen.slice(Math.max(seen.lastIndexOf('/'), seen.lastIndexOf('\\')) + 1).trim();
  if (/^\.*$/.test(own)) {
    return '';
  }
  return own.length > MAX_FILE_NAME
    ? safeName(`${own.slice(0, MAX_FILE_NAME - END - 1)}…${own.slice(-END)}`, MAX_FILE_NAME)
    : own;
}
