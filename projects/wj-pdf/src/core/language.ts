/** Longer than any language that a file may name. */
const MAX_LANGUAGE = 100;

/** The language that a file declares, as HTML wants it, or an empty text when it is not one. */
export function languageOf(value: unknown): string {
  if (typeof value !== 'string' || value.length > MAX_LANGUAGE) {
    return '';
  }
  try {
    return Intl.getCanonicalLocales(value.trim())[0] ?? '';
  } catch {
    return '';
  }
}
