import type { PageViewport, PDFPageProxy } from 'pdfjs-dist';

import type { Size } from './layout';

/** CSS pixels, 96 for an inch, for a point of the document, 72 for an inch. */
const PIXELS_PER_POINT = 96 / 72;

/** A page at a zoom where 1 is 100 %: pdf.js counts in points instead. */
export function pageViewport(page: PDFPageProxy, zoom: number): PageViewport {
  return page.getViewport({ scale: zoom * PIXELS_PER_POINT });
}

/** The size of a page at a zoom of 1. */
export function pageSize(page: PDFPageProxy): Size {
  const { width, height } = pageViewport(page, 1);
  return { width, height };
}
