const SCHEMES: readonly string[] = ['http:', 'https:', 'mailto:', 'tel:'];

/** Of an address, in characters. */
const MAX_ADDRESS = 8192;

/**
 * An address written in a file, as the browser reads it: what is checked is what the element gets.
 * `null` when it must not be shown (D15).
 */
export function safeAddress(address: unknown): string | null {
  if (typeof address !== 'string' || address.length > MAX_ADDRESS) {
    return null;
  }
  try {
    const { protocol, username, password, href } = new URL(address);
    // `https://bank.example@other.example` goes to the second, and looks like the first.
    return SCHEMES.includes(protocol) && !username && !password ? href : null;
  } catch {
    // Not a whole address: we do not know what it is relative to.
    return null;
  }
}

/** Control characters, halves of a character, and those that turn the order of the others. */
const UNWANTED = /[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/gu;
/** A character that is seen. The last one is the Braille pattern without dots. */
const SEEN = /[^\p{Default_Ignorable_Code_Point}\p{White_Space}\u2800]/u;

/**
 * A text written in a file, on one line and not longer than the limit. Empty when nothing of it
 * would be seen.
 */
export function shortText(text: unknown, limit: number): string {
  if (typeof text !== 'string') {
    return '';
  }
  const short = text.trim().slice(0, limit).replace(/\s+/g, ' ').replace(UNWANTED, '');
  return SEEN.test(short) ? short : '';
}

/** What tells the reader where an address goes: its host, or who gets the mail or the call. */
export function hostOf(address: string): string {
  const { host, pathname } = new URL(address);
  return host || pathname;
}
