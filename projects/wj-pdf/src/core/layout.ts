/**
 * Where the pages are, in CSS pixels from the top of the document. No DOM, no state.
 *
 * The pages are in bands, one after the other: a band is one page, or some side by side.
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
  /** Where the space above each band begins, then the end of the last band: bands + 1 entries. */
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
  /** The space above each band, and after the last one. It does not change with the zoom. */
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
  const layout: Layout = { sizes, scale, starts, firsts, between, only, gap };
  if (only !== null) {
    starts[count] = gap + bandHeight(layout, only);
    return layout;
  }
  for (let band = 0; band < count; band++) {
    starts[band + 1] = starts[band] + bandHeight(layout, band) + gap;
  }
  return layout;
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

/** The band at a position. The space above a band belongs to it. */
export function bandAt({ starts, only }: Layout, top: number): number {
  return only ?? lastUpTo(starts, top);
}

/** The height of the highest page of a band. */
export function bandHeight(layout: Layout, band: number): number {
  let height = 0;
  for (let index = layout.firsts[band]; index < layout.firsts[band + 1]; index++) {
    height = Math.max(height, pageHeight(layout, index));
  }
  return height;
}

export function pageTop(layout: Layout, index: number): number {
  return layout.starts[bandOf(layout, index)] + layout.gap;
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

/** The height of the content, 0 without pages. */
export function documentHeight(layout: Layout): number {
  const count = bandCount(layout);
  return count === 0 ? 0 : layout.starts[count] + layout.gap;
}

/** The pages to keep in the DOM: those of the bands in the window, and of one on each side. */
export function mountedPages(layout: Layout, top: number, windowHeight: number): PageRange {
  return pagesInWindow(layout, top, windowHeight, 1);
}

/** Those of the bands in the window, and of some on each side. */
export function pagesInWindow(
  layout: Layout,
  top: number,
  windowHeight: number,
  beside = 0,
): PageRange {
  const count = bandCount(layout);
  if (count === 0 || windowHeight <= 0) {
    return { first: 0, end: 0 };
  }
  const first = Math.max(0, bandAt(layout, top) - beside);
  // A band of which only the space above is in the window is not seen.
  const end = Math.min(count, bandAt(layout, top + windowHeight - layout.gap) + 1 + beside);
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
