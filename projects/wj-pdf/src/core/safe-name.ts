import { shortText } from './addresses';

/**
 * Letters that nobody sees, or that change the order of the others. Those that join letters, or choose
 * their shape, stay: some languages are written with them.
 */
const UNSEEN =
  /(?!\u200C|\u200D|[\u180B-\u180D\u180F\uFE00-\uFE0F\u{E0100}-\u{E01EF}])[\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;

/** A name written in a file, as the reader sees it: on one line, and not longer than the limit. */
export function safeName(name: unknown, limit: number): string {
  return shortText(shortText(name, limit).replace(UNSEEN, ''), limit);
}
