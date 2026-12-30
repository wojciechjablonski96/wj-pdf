import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;
type TextItem = Extract<TextContent['items'][number], { str: string }>;

/** Of a longer page only the start is searched: a file can put millions of characters in one. */
export const MAX_TEXT = 200_000;

/** A page and the pieces of its text, the same as those of its text layer. */
export interface ReadPage {
  readonly page: PDFPageProxy;
  readonly pieces: readonly TextItem[];
  /** Whether the page has more text than `MAX_TEXT`. */
  readonly isCut: boolean;
}

/** A part of a page as the reader sees it, turned too. From 0 to 1 of its sides. */
export interface PagePart {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function lengthOf({ str, hasEOL }: TextItem): number {
  return str.length + (hasEOL ? 1 : 0);
}

/** Rejects when the signal says so: pdf.js never answers when the connection is lost. */
function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) {
      stop();
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

/** Reads the text of a page, from 0. */
export async function readPage(
  document: PDFDocumentProxy,
  index: number,
  signal: AbortSignal,
): Promise<ReadPage> {
  const page = await Promise.race([document.getPage(index + 1), aborted(signal)]);
  const source: ReadableStream<TextContent> = page.streamTextContent();
  // Stopped through the stream, as for the text layer.
  const reader = source.pipeThrough(new TransformStream(), { signal }).getReader();
  const pieces: TextItem[] = [];
  let length = 0;
  while (length <= MAX_TEXT) {
    const { done, value } = await reader.read();
    if (done) {
      return { page, pieces, isCut: false };
    }
    for (const item of value.items) {
      if ('str' in item) {
        pieces.push(item);
        length += lengthOf(item);
      }
    }
  }
  // Nobody waits for the rest.
  reader.cancel().catch(() => undefined);
  return { page, pieces, isCut: true };
}

/** The text of a page. Its positions are those of the text layer, where an end of line is a `<br>`. */
export function textOf({ pieces }: Pick<ReadPage, 'pieces'>): string {
  const text = pieces.map(({ str, hasEOL }) => (hasEOL ? `${str}\n` : str)).join('');
  return text.slice(0, MAX_TEXT);
}

/**
 * Where a part of the text is on its page. Of a part made of more pieces, where the first one is.
 * `null` when there is no such text, or the file gives numbers that are not a place.
 */
export function placeOf(
  { pieces }: Pick<ReadPage, 'pieces'>,
  { start, end }: { readonly start: number; readonly end: number },
  viewport: PageViewport,
): PagePart | null {
  let offset = 0;
  const piece = pieces.find((item) => {
    const isHere = start < offset + item.str.length;
    offset += isHere ? 0 : lengthOf(item);
    return isHere;
  });
  if (!piece) {
    return null;
  }
  const [a, b, c, d, x, y] = piece.transform as number[];
  // Upright text goes down, and has no width.
  const isVertical = piece.width === 0 && piece.height > 0;
  const size = Math.hypot(a, b) || 1;
  const height = Math.hypot(c, d) || 1;
  const along = isVertical
    ? [(-c / height) * piece.height, (-d / height) * piece.height]
    : [(a / size) * piece.width, (b / size) * piece.width];
  const across = isVertical ? [a, b] : [c, d];
  const corners = [start, Math.min(end, offset + piece.str.length)].flatMap((position) => {
    const part = (position - offset) / piece.str.length;
    return [0, 1].map((side) =>
      viewport.convertToViewportPoint(
        x + along[0] * part + across[0] * side,
        y + along[1] * part + across[1] * side,
      ),
    );
  });
  if (!corners.flat().every(Number.isFinite)) {
    return null;
  }
  const inPage = (value: number, side: number) => Math.min(1, Math.max(0, value / side));
  const across01 = corners.map(([left]) => inPage(left, viewport.width));
  const down01 = corners.map(([, top]) => inPage(top, viewport.height));
  return {
    left: Math.min(...across01),
    right: Math.max(...across01),
    top: Math.min(...down01),
    bottom: Math.max(...down01),
  };
}
