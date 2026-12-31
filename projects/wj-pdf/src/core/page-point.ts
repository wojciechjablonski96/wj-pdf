import type { PDFPageProxy } from 'pdfjs-dist';

import type { WjPdfNotePlace } from './note-types';
import { pageViewport } from './page-viewport';
import type { WjPdfRotation } from './rotation';

/** A point of the window of the browser. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/** Never for a point that is not a number. */
export function isInside({ left, right, top, bottom }: DOMRect, { x, y }: Point): boolean {
  return x >= left && x < right && y >= top && y < bottom;
}

/** Enough for any screen, and short in the data of the app. */
const rounded = (value: number) => Math.round(value * 100) / 100;

/** The place in the file of a point of the window, on a page that is in this box. */
export function placeIn(
  page: PDFPageProxy,
  turn: WjPdfRotation,
  box: DOMRect,
  point: Point,
): WjPdfNotePlace | null {
  const viewport = pageViewport(page, 1, turn);
  const [x, y] = (
    viewport.convertToPdfPoint(
      ((point.x - box.left) / box.width) * viewport.width,
      ((point.y - box.top) / box.height) * viewport.height,
    ) as number[]
  ).map(rounded);
  const rotation = viewport.rotation as WjPdfRotation;
  return Number.isFinite(x) && Number.isFinite(y)
    ? { page: page.pageNumber, x, y, rotation }
    : null;
}
