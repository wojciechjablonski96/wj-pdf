import type { PageViewport, PDFPageProxy } from 'pdfjs-dist';

import type { Size } from './layout';
import { toRotation } from './rotation';

/** CSS pixels, 96 for an inch, for a point of the document, 72 for an inch. */
const PIXELS_PER_POINT = 96 / 72;

/**
 * A page at a zoom where 1 is 100 %: pdf.js counts in points instead. `rotation` is that of the
 * reader, on top of the one in the file, which pdf.js gives as it is written: it can be a text.
 */
export function pageViewport(page: PDFPageProxy, zoom: number, rotation = 0): PageViewport {
  return page.getViewport({
    scale: zoom * PIXELS_PER_POINT,
    rotation: (toRotation(page.rotate) + rotation) % 360,
  });
}

/** In CSS pixels. A file can declare a side that is endless, or almost nothing. */
const MIN_SIDE = 1;
const MAX_SIDE = 100_000;

function possible(side: number): number {
  return Math.min(MAX_SIDE, Math.max(MIN_SIDE, side));
}

/** The size of a page at a zoom of 1. */
export function pageSize(page: PDFPageProxy, rotation = 0): Size {
  const { width, height } = pageViewport(page, 1, rotation);
  return { width: possible(width), height: possible(height) };
}
