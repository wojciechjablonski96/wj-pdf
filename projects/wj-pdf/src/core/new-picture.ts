import type { PDFPageProxy } from 'pdfjs-dist';

import type { Size } from './layout';
import type { WjPdfNewNote, WjPdfNotePlace } from './note-types';
import { placeIn, rounded } from './page-point';
import { readPicture } from './picture-file';
import type { WjPdfRotation } from './rotation';

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/** What the reader looks at now. */
export interface View {
  /** Where the pages are seen, in the window of the browser. */
  readonly window: Edges;
  readonly turn: WjPdfRotation;
  /** The pages that have arrived, each in its box. */
  readonly pages: readonly { readonly page: PDFPageProxy; readonly box: DOMRect }[];
}

/** A part of a page, in the units of the file: `x` and `y` are its lowest left corner. */
type PagePart = WjPdfNotePlace & Size;

/** How much of what is seen a new picture takes at most, on each side. */
const SHARE = 0.5;
/** In points for each pixel of the picture: as large as the browser would show it. */
const NATURAL = 72 / 96;
/** In points. A smaller one could not be taken with a finger. */
const SMALLEST = 8;

function commonOf(one: Edges, other: Edges): Edges {
  return {
    left: Math.max(one.left, other.left),
    top: Math.max(one.top, other.top),
    right: Math.min(one.right, other.right),
    bottom: Math.min(one.bottom, other.bottom),
  };
}

/** The largest part of a page that the reader sees. */
function seenPart({ window, turn, pages }: View): PagePart | null {
  let most = 0;
  let seen: PagePart | null = null;
  for (const { page, box } of pages) {
    const { left, top, right, bottom } = commonOf(window, box);
    const area = Math.max(0, right - left) * Math.max(0, bottom - top);
    const from = area > most ? placeIn(page, turn, box, { x: left, y: top }) : null;
    const to = from && placeIn(page, turn, box, { x: right, y: bottom });
    if (to) {
      most = area;
      seen = {
        ...from,
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      };
    }
  }
  return seen;
}

/** An app without types can give anything. */
const isWidth = (value: unknown): value is number => Number.isFinite(value) && Number(value) > 0;

/**
 * The place of something of this size, in pixels: in the middle of what is seen, and upright. `wanted`
 * is how wide it is to be, in points.
 */
function middleOf(
  { page, rotation, x, y, width, height }: PagePart,
  size: Size,
  wanted?: number,
): PagePart {
  // On a page that lies on its side, what is wide goes along the height of the file.
  const [across, down] = rotation % 180 ? [size.height, size.width] : [size.width, size.height];
  const all = Math.min(width / across, height / down);
  const usual = isWidth(wanted) ? wanted / size.width : Math.min(NATURAL, SHARE * all);
  // A thin one keeps its shape, and grows only while all of it is seen.
  const scale = Math.min(Math.max(usual, SMALLEST / Math.min(across, down)), all);
  const [wide, high] = [across, down].map((side) => rounded(Math.max(1, side * scale)));
  return {
    page,
    rotation,
    x: rounded(x + (width - wide) / 2),
    y: rounded(y + (height - high) / 2),
    width: wide,
    height: high,
  };
}

export type NewPicture = Extract<WjPdfNewNote, { readonly kind: 'picture' }>;

/** What a note of the picture in this file has. `view` is asked when the file is read. */
export async function newPicture(
  file: Blob,
  view: () => View | null,
  width?: number,
): Promise<NewPicture | null> {
  // The file may be gone, and a browser may not know what is in it.
  const picture = await readPicture(file).catch(() => null);
  const now = picture && view();
  const seen = now && seenPart(now);
  return seen && { kind: 'picture', data: picture.data, ...middleOf(seen, picture, width) };
}
