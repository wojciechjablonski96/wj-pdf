import { safeName } from './safe-name';

/** In letters. A name is a number or a few words. */
const MAX_LABEL = 100;

/** The names of the pages as pdf.js gives them. An empty list when they say no more than the numbers. */
export function toPageLabels(labels: unknown, count: number): readonly string[] {
  if (!Array.isArray(labels)) {
    return [];
  }
  const names = Array.from({ length: count }, (_, i) => safeName(labels[i], MAX_LABEL));
  return names.some((name, i) => name !== '' && name !== String(i + 1)) ? names : [];
}

/** The name of a page, from 1. `null` when the file gives it none. */
export function labelOf(labels: readonly string[] | null, page: number): string | null {
  return labels?.[page - 1] || null;
}

/**
 * The page that the reader asks for, by its name or by its number. `null` when it is neither. Of two
 * equal names the first counts.
 */
export function pageNamed(labels: readonly string[] | null, text: string): number | null {
  const asked = text.trim();
  if (asked === '') {
    return null;
  }
  const exact = labels?.indexOf(asked) ?? -1;
  if (exact >= 0) {
    return exact + 1;
  }
  const lower = asked.toLowerCase();
  const similar = labels?.findIndex((label) => label.toLowerCase() === lower) ?? -1;
  if (similar >= 0) {
    return similar + 1;
  }
  return /^\d+$/.test(asked) ? Number(asked) : null;
}
