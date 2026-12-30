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

/** The space above each page, and after the last one. It does not change with the zoom. */
export const GAP = 16;
/** The space at the two sides of a page as wide as the window, in all. */
export const SIDE_MARGIN = 32;

const MIN_SCALE = 0.1;
const MAX_SCALE = 10;

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The scale at which a page fills the width of the window. */
export function pageWidthScale(windowWidth: number, page: Size): number {
  return clampScale((windowWidth - SIDE_MARGIN) / page.width);
}

/** The scale at which a whole page is in the window, with a space on all sides. */
export function pageFitScale(window: Size, page: Size): number {
  const width = (window.width - SIDE_MARGIN) / page.width;
  const height = (window.height - 2 * GAP) / page.height;
  return clampScale(Math.min(width, height));
}

/** The size of a page after a turn of some quarters, in degrees. */
export function turned(size: Size, rotation: number): Size {
  return rotation % 180 === 0 ? size : { width: size.height, height: size.width };
}

/** Where the space above each page begins, then the end of the last page: pages + 1 entries. */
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

export function pageTop(offsets: Float64Array, index: number): number {
  return offsets[index] + GAP;
}

export function pageHeight(offsets: Float64Array, index: number): number {
  return offsets[index + 1] - offsets[index] - GAP;
}

/** The height of the content, 0 without pages. */
export function documentHeight(offsets: Float64Array): number {
  const count = pageCount(offsets);
  return count === 0 ? 0 : offsets[count] + GAP;
}

/** The page at a position. The space above a page belongs to it. */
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
    // A page of which only the space above is in the window is not seen.
    end: Math.min(count, pageAt(offsets, top + windowHeight - GAP) + 2),
  };
}
