/** Where the pages are, in CSS pixels from the top of the document. No DOM, no state. */

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Pages from `first` up to `end`, which is not included. Indexes start from 0. */
export interface PageRange {
  readonly first: number;
  readonly end: number;
}

/** The space after each page, the last one included. It does not change with the zoom. */
export const GAP = 10;
/** The space at the two sides of a page as wide as the window, in all. */
export const SIDE_MARGIN = 24;

const MIN_SCALE = 0.1;
const MAX_SCALE = 10;

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The scale at which a page fills the width of the window. */
export function pageWidthScale(windowWidth: number, page: Size): number {
  return clampScale((windowWidth - SIDE_MARGIN) / page.width);
}

/** The top of each page, then the height of the whole document: one entry more than the pages. */
export function pageOffsets(sizes: readonly Size[], scale: number): Float64Array {
  const offsets = new Float64Array(sizes.length + 1);
  sizes.forEach(({ height }, index) => {
    offsets[index + 1] = offsets[index] + height * scale + GAP;
  });
  return offsets;
}

export function pageCount(offsets: Float64Array): number {
  return offsets.length - 1;
}

export function pageHeight(offsets: Float64Array, index: number): number {
  return offsets[index + 1] - offsets[index] - GAP;
}

/** The page at a position. The space after a page belongs to it. */
export function pageAt(offsets: Float64Array, top: number): number {
  let low = 0;
  let high = Math.max(0, pageCount(offsets) - 1);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (offsets[middle] <= top) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

/** The pages to keep in the DOM: those in the window, and one on each side. */
export function mountedPages(offsets: Float64Array, top: number, windowHeight: number): PageRange {
  const count = pageCount(offsets);
  if (count === 0 || windowHeight <= 0) {
    return { first: 0, end: 0 };
  }
  return {
    first: Math.max(0, pageAt(offsets, top) - 1),
    end: Math.min(count, pageAt(offsets, top + windowHeight) + 2),
  };
}
