import type { WjPdfPlace, WjPdfRotation, WjPdfZoom } from '@wojciechjablonski/pdf-viewer-angular';

/** Where the reader was in a document. */
export interface SavedPlace extends WjPdfPlace {
  readonly zoom: WjPdfZoom;
  readonly rotation: WjPdfRotation;
}

const START: SavedPlace = { page: 1, position: 0, zoom: 'page-width', rotation: 0 };
const WORDS: readonly WjPdfZoom[] = ['auto', 'page-width', 'page-fit'];
const ROTATIONS: readonly WjPdfRotation[] = [0, 90, 180, 270];

function isZoom(zoom: unknown): zoom is WjPdfZoom {
  return typeof zoom === 'number' || WORDS.some((word) => word === zoom);
}

/** The place kept under a key. What is missing, or was written by something else, is as at the start. */
export function readPlace(key: string): SavedPlace {
  try {
    const kept: Partial<Record<keyof SavedPlace, unknown>> = JSON.parse(
      localStorage.getItem(key) ?? '{}',
    );
    return {
      page: typeof kept.page === 'number' ? kept.page : START.page,
      position: typeof kept.position === 'number' ? kept.position : START.position,
      zoom: isZoom(kept.zoom) ? kept.zoom : START.zoom,
      rotation: ROTATIONS.find((rotation) => rotation === kept.rotation) ?? START.rotation,
    };
  } catch {
    return START;
  }
}

/** The browser can refuse, as with the cookies off: the next visit starts from the first page. */
export function keepPlace(key: string, place: SavedPlace): void {
  try {
    localStorage.setItem(key, JSON.stringify(place));
  } catch {
    // Nothing to tell the reader: the document works all the same.
  }
}
