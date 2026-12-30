import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { pageViewport } from './page-viewport';
import { isUpwards, type WjPdfRotation } from './rotation';

/** As the file writes it: a page, `{ name: kind }`, and the numbers of that kind. Nobody has checked it. */
export type Destination = readonly unknown[];

/** Where a link or a line of the outline goes. */
export interface Target {
  /** From 0. A page that the document has. */
  readonly index: number;
  readonly destination: Destination;
}

type Reference = Parameters<PDFDocumentProxy['getPageIndex']>[0];

/** The index of a page, from 0. Rejects when the reference is not that of a page. */
type FindPage = (reference: Reference) => Promise<number>;

/** Asks once for each page: many lines of an outline go to the same one. */
export function pageFinder(document: PDFDocumentProxy): FindPage {
  const pages = new Map<string, Promise<number>>();
  return (reference) => {
    const key = `${reference.num} ${reference.gen}`;
    const page = pages.get(key) ?? document.getPageIndex(reference);
    pages.set(key, page);
    return page;
  };
}

function isReference(page: unknown): page is Reference {
  return typeof page === 'object' && page !== null && 'num' in page && 'gen' in page;
}

/** The target of a destination of the file, by its name or as a list. `null` when it goes nowhere. */
export async function resolveDestination(
  document: PDFDocumentProxy,
  dest: unknown,
  findPage: FindPage = (reference) => document.getPageIndex(reference),
): Promise<Target | null> {
  try {
    const destination: unknown =
      typeof dest === 'string' ? await document.getDestination(dest) : dest;
    if (!Array.isArray(destination)) {
      return null;
    }
    const [page]: unknown[] = destination;
    const index = isReference(page) ? await findPage(page) : page;
    // pdf.js gives a number as the file wrote it.
    const isPage =
      typeof index === 'number' &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < document.numPages;
    return isPage ? { index, destination } : null;
  } catch {
    // The reference is not that of a page, or the document is closed.
    return null;
  }
}

/** Where the numbers of each kind are in the list: those from the bottom, and those from the left. */
const PLACES: Readonly<Record<string, { readonly top: number[]; readonly left: number[] }>> = {
  XYZ: { top: [3], left: [2] },
  FitH: { top: [2], left: [] },
  FitBH: { top: [2], left: [] },
  FitV: { top: [], left: [2] },
  FitBV: { top: [], left: [2] },
  FitR: { top: [3, 5], left: [2, 4] },
};
const NO_PLACES = { top: [], left: [] };

function kindOf([, kind]: Destination): string {
  return typeof kind === 'object' && kind !== null && 'name' in kind ? String(kind.name) : '';
}

/**
 * Which part of the height of its page a target is at, from 0 to 1, or `null` when it does not say.
 * The page is as the reader sees it: cut and rotated by the file, then turned by the reader. Of a
 * rectangle it is the side where its text begins (D16). The place across the page and the zoom of the
 * target are ignored (D15).
 */
export function positionIn(
  page: PDFPageProxy,
  { destination }: Target,
  rotation: WjPdfRotation,
): number | null {
  const viewport = pageViewport(page, 1, rotation);
  const isUpright = viewport.rotation % 180 === 0;
  const kind = kindOf(destination);
  const places = Object.hasOwn(PLACES, kind) ? PLACES[kind] : NO_PLACES;
  const numbers = (isUpright ? places.top : places.left).map((place) => destination[place]);
  if (!numbers.length || !numbers.every((number) => Number.isFinite(number))) {
    return null;
  }
  const heights = (numbers as number[]).map(
    (number) =>
      (isUpright
        ? viewport.convertToViewportPoint(0, number)
        : viewport.convertToViewportPoint(number, 0))[1],
  );
  const start = isUpwards(rotation) ? Math.max(...heights) : Math.min(...heights);
  return Math.min(1, Math.max(0, start / viewport.height));
}
