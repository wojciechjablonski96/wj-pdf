import { GAP, SIDE_MARGIN, type Size } from './layout';

/**
 * How the pages follow each other: one under the other, all in one row, as many side by side as there is
 * room for, under each other in rows, or one page at a time, that the reader turns.
 */
export type WjPdfScroll = 'vertical' | 'horizontal' | 'wrapped' | 'page';

/**
 * The pages side by side: none, two with the odd page on the left, or two with the even page on the left,
 * as in a book whose cover is page 1.
 */
export type WjPdfSpread = 'none' | 'odd' | 'even';

/** An app without types can give any value. */
export function toScroll(value: unknown): WjPdfScroll {
  return value === 'horizontal' || value === 'wrapped' || value === 'page' ? value : 'vertical';
}

/** Whether the pages can be in pairs. In the wrapped scroll the width decides, and a row has them all. */
export function hasSpreads(scroll: WjPdfScroll): boolean {
  return scroll === 'vertical' || scroll === 'page';
}

export function toSpread(value: unknown): WjPdfSpread {
  return value === 'odd' || value === 'even' ? value : 'none';
}

/** The first page of the band of a page, both from 0. */
export function spreadStart(index: number, spread: WjPdfSpread): number {
  if (spread === 'none') {
    return index;
  }
  const isOnRight = index % 2 === (spread === 'odd' ? 1 : 0);
  return isOnRight ? Math.max(0, index - 1) : index;
}

/** The band of a page, both from 0. */
export function spreadBand(index: number, spread: WjPdfSpread): number {
  if (spread === 'none') {
    return index;
  }
  return spread === 'odd' ? Math.floor(index / 2) : Math.ceil(index / 2);
}

/** The first page of each band, from 0. */
export function spreadBands(count: number, spread: WjPdfSpread): number[] {
  return Array.from({ length: count }, (_, index) => index).filter(
    (index) => spreadStart(index, spread) === index,
  );
}

/** What the band of a page takes at a scale of 1. */
export function spreadSize(sizes: readonly Size[], index: number, spread: WjPdfSpread): Size {
  const start = spreadStart(index, spread);
  const next = start + 1;
  const isPair = next < sizes.length && spreadStart(next, spread) === start;
  const { width, height } = sizes[start];
  return isPair
    ? { width: width + sizes[next].width, height: Math.max(height, sizes[next].height) }
    : { width, height };
}

/** Whether a document of that many pages has two of them side by side. */
export function hasPairs(count: number, spread: WjPdfSpread): boolean {
  return spread !== 'none' && count > (spread === 'odd' ? 1 : 2);
}

/** The first page of each band, when each band takes the pages that fit in the width of the window. */
export function wrappedBands(sizes: readonly Size[], scale: number, windowWidth: number): number[] {
  const room = windowWidth - SIDE_MARGIN;
  const firsts: number[] = [];
  let taken = Infinity;
  sizes.forEach((size, index) => {
    const width = size.width * scale;
    if (taken + GAP + width <= room) {
      taken += GAP + width;
    } else {
      // Also a page that is wider than the window.
      firsts.push(index);
      taken = width;
    }
  });
  return firsts;
}
