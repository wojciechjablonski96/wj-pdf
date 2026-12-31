/**
 * Where the pages are, in CSS pixels from the start of the document. No DOM, no state.
 *
 * The pages are in bands, one after the other: a band is one page, or some side by side. The bands go down,
 * or to the right when the pages are in a row. A length is along that way.
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Pages from `first` up to `end`, which is not included. Indexes start from 0. */
export interface PageRange {
  readonly first: number;
  readonly end: number;
}

export interface Layout {
  /** At a scale of 1. */
  readonly sizes: readonly Size[];
  readonly scale: number;
  /** Whether the bands go to the right, and not down. Then each one has one page. */
  readonly isRow: boolean;
  /** The height of the highest page of a row. In the other layouts it is 0: nothing asks for it. */
  readonly highest: number;
  /** Where the space before each band begins, then the end of the last band: bands + 1 entries. */
  readonly starts: Float64Array;
  /** The first page of each band, then the number of pages: bands + 1 entries. */
  readonly firsts: Float64Array;
  /**
   * The space between the pages of a band. `null` when no band has more than one: then each page is in
   * the middle of the window by itself.
   */
  readonly between: number | null;
  /**
   * The only band that is seen, when the reader turns the pages one band at a time. All the bands are then
   * at the same place, and the document is as high as this one. `null` when they follow each other.
   */
  readonly only: number | null;
  /** The space before each band, and after the last one. It does not change with the zoom. */
  readonly gap: number;
}

/** That space, but in the presentation: there is none there. */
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
  return wholeScale({ width: window.width - SIDE_MARGIN, height: window.height - 2 * GAP }, page);
}

/** The scale at which a page is as large as it can be in the window. */
export function wholeScale(window: Size, page: Size): number {
  return clampScale(Math.min(window.width / page.width, window.height / page.height));
}

/** The size of a page after a turn of some quarters, in degrees. */
export function turned(size: Size, rotation: number): Size {
  return rotation % 180 === 0 ? size : { width: size.height, height: size.width };
}

/** One page for each band. */
export function columnLayout(sizes: readonly Size[], scale: number): Layout {
  return bandLayout(sizes, scale, Array.from(sizes.keys()), null);
}

/** Each band begins with one of the pages in `starting`, from 0 and in order. The first one is 0. */
export function bandLayout(
  sizes: readonly Size[],
  scale: number,
  starting: readonly number[],
  between: number | null = 0,
  only: number | null = null,
  gap = GAP,
): Layout {
  const count = starting.length;
  const firsts = new Float64Array(count + 1);
  const starts = new Float64Array(count + 1);
  firsts.set(starting);
  firsts[count] = sizes.length;
  const flags = { isRow: false, highest: 0 };
  const layout: Layout = { sizes, scale, ...flags, starts, firsts, between, only, gap };
  if (only === null) {
    follow(layout);
  } else {
    starts[count] = gap + bandLength(layout, only);
  }
  return layout;
}

/** One page for each band, from left to right. */
export function rowLayout(sizes: readonly Size[], scale: number): Layout {
  const highest = sizes.reduce((height, size) => Math.max(height, size.height), 0) * scale;
  const layout = { ...columnLayout(sizes, scale), isRow: true, highest };
  follow(layout);
  return layout;
}

/** Puts each band after the one before. */
function follow(layout: Layout): void {
  const { starts, gap } = layout;
  for (let band = 0; band < bandCount(layout); band++) {
    starts[band + 1] = starts[band] + bandLength(layout, band) + gap;
  }
}

export function pageCount({ sizes }: Layout): number {
  return sizes.length;
}

export function bandCount({ starts }: Layout): number {
  return starts.length - 1;
}

/** The band of a page. */
export function bandOf({ firsts }: Layout, index: number): number {
  return lastUpTo(firsts, index);
}

/** The band at a position. The space before a band belongs to it. */
export function bandAt({ starts, only }: Layout, position: number): number {
  return only ?? lastUpTo(starts, position);
}

/** The length of the longest page of a band. */
export function bandLength(layout: Layout, band: number): number {
  let length = 0;
  for (let index = layout.firsts[band]; index < layout.firsts[band + 1]; index++) {
    length = Math.max(length, pageLength(layout, index));
  }
  return length;
}

/** The top of a page, or its left side when the pages are in a row. */
export function pageStart(layout: Layout, index: number): number {
  return layout.starts[bandOf(layout, index)] + layout.gap;
}

/** The height of a page, or its width when the pages are in a row. */
export function pageLength(layout: Layout, index: number): number {
  return layout.isRow ? layout.sizes[index].width * layout.scale : pageHeight(layout, index);
}

export function pageHeight({ sizes, scale }: Layout, index: number): number {
  return sizes[index].height * scale;
}

/** How far a page is from the left edge of its band. */
export function pageLeft(layout: Layout, index: number): number {
  let left = 0;
  for (let before = layout.firsts[bandOf(layout, index)]; before < index; before++) {
    left += layout.sizes[before].width * layout.scale + (layout.between ?? 0);
  }
  return left;
}

/** From the left edge of the first page of a band to the right edge of the last one. */
export function bandWidth({ sizes, scale, firsts, between }: Layout, band: number): number {
  let width = 0;
  for (let index = firsts[band]; index < firsts[band + 1]; index++) {
    width += sizes[index].width * scale;
  }
  return width + (firsts[band + 1] - firsts[band] - 1) * (between ?? 0);
}

/** From before the first band to after the last one, 0 without pages. */
export function documentLength(layout: Layout): number {
  const count = bandCount(layout);
  return count === 0 ? 0 : layout.starts[count] + layout.gap;
}

/** The size of the content. The width is `null` when it is that of the window. */
export function contentSize(layout: Layout): {
  readonly width: number | null;
  readonly height: number;
} {
  const length = documentLength(layout);
  if (!layout.isRow) {
    return { width: null, height: length };
  }
  return { width: length, height: length && layout.highest + 2 * layout.gap };
}

/** The pages to keep in the DOM: those of the bands in the window, and of one on each side. */
export function mountedPages(layout: Layout, edge: number, windowLength: number): PageRange {
  return pagesInWindow(layout, edge, windowLength, 1);
}

/** Those of the bands in the window, and of some on each side. */
export function pagesInWindow(
  layout: Layout,
  edge: number,
  windowLength: number,
  beside = 0,
): PageRange {
  const count = bandCount(layout);
  if (count === 0 || windowLength <= 0) {
    return { first: 0, end: 0 };
  }
  const first = Math.max(0, bandAt(layout, edge) - beside);
  // A band of which only the space before is in the window is not seen.
  const end = Math.min(count, bandAt(layout, edge + windowLength - layout.gap) + 1 + beside);
  return { first: layout.firsts[first], end: layout.firsts[end] };
}

/** The index of the last entry up to a value. Not that of the entry at the end; 0 when there is none. */
function lastUpTo(sorted: Float64Array, value: number): number {
  let low = 0;
  let high = Math.max(0, sorted.length - 2);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (sorted[middle] <= value) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}
