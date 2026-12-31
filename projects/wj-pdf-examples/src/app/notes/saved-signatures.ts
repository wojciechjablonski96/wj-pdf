import type { WjPdfSignature } from '@wojciechjablonski/pdf-viewer-angular';

/**
 * A signature is personal: where people sign in, there must be one key for each of them, and what is
 * under it must go away when they sign out.
 */
const KEY = 'wj-pdf-example:signatures';

/** The toolbar leaves out what is not a signature: here it can be anything. */
export function readSignatures(): readonly WjPdfSignature[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as WjPdfSignature[];
  } catch {
    return [];
  }
}

/** When the browser refuses, they last as long as the page. */
export function saveSignatures(signatures: readonly WjPdfSignature[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(signatures));
  } catch {
    console.warn('The signatures cannot be kept');
  }
}
