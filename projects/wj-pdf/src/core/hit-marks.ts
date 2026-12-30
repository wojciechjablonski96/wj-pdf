import type { Marks, WjPdfHit } from './search';

/** The names for the styles. All the viewers of the browser page share them. */
const HIT = 'wj-pdf-hit';
const CURRENT_HIT = 'wj-pdf-current-hit';

/** The most for a page: a file can have a million letters in one. The current hit is marked anyway. */
export const MAX_MARKS = 2000;

const NO_HITS: readonly WjPdfHit[] = [];
const NO_MARKS: Marks = { pages: [], current: null, isAll: false };

/** The nodes of a text, and where each begins and ends in the text of the page. */
interface TextPieces {
  readonly nodes: readonly Text[];
  readonly starts: readonly number[];
  readonly length: number;
}

/** The text of a page in the DOM, and what is marked in it. */
interface MarkedText {
  readonly index: number;
  readonly container: HTMLElement;
  /** Read when it is needed: most of the time nobody searches. */
  pieces: TextPieces | null;
  hits: readonly WjPdfHit[];
  current: WjPdfHit | null;
  hitRanges: readonly StaticRange[];
  currentRanges: readonly StaticRange[];
}

function isSupported(): boolean {
  return typeof Highlight === 'function' && !!CSS.highlights;
}

/** Takes away the old ranges and adds the new ones. An empty highlight does not stay. */
function replaceRanges(
  name: string,
  old: readonly StaticRange[],
  ranges: readonly StaticRange[],
): void {
  const highlight = CSS.highlights.get(name) ?? new Highlight();
  old.forEach((range) => highlight.delete(range));
  ranges.forEach((range) => highlight.add(range));
  if (highlight.size > 0) {
    CSS.highlights.set(name, highlight);
  } else {
    CSS.highlights.delete(name);
  }
}

function piecesOf(container: HTMLElement): TextPieces {
  const nodes: Text[] = [];
  const starts: number[] = [];
  const walker = container.ownerDocument.createTreeWalker(
    container,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  let length = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node instanceof Text) {
      nodes.push(node);
      starts.push(length);
      length += node.length;
    } else if (node.nodeName === 'BR') {
      length++;
    }
  }
  return { nodes, starts, length };
}

/** The last piece that begins at a position or before. */
function pieceAt(starts: readonly number[], position: number): number {
  let first = 0;
  let end = starts.length;
  while (end - first > 1) {
    const middle = (first + end) >> 1;
    if (starts[middle] <= position) {
      first = middle;
    } else {
      end = middle;
    }
  }
  return first;
}

/** `null` when the text is not there: pdf.js stops after very many pieces. */
function rangeOf(pieces: TextPieces, { start, end }: WjPdfHit): StaticRange | null {
  const { nodes, starts, length } = pieces;
  if (!nodes.length || end > length) {
    return null;
  }
  const first = pieceAt(starts, start);
  const last = pieceAt(starts, end - 1);
  return new StaticRange({
    startContainer: nodes[first],
    startOffset: start - starts[first],
    endContainer: nodes[last],
    // A hit can end with a line, after a hyphen: the end of a line is in no node.
    endOffset: Math.min(end - starts[last], nodes[last].length),
  });
}

function rangesOf(pieces: TextPieces, hits: readonly WjPdfHit[]): StaticRange[] {
  return hits.map((hit) => rangeOf(pieces, hit)).filter((range) => range !== null);
}

/**
 * Marks the hits of one viewer in the texts that are in the DOM, with the highlights of the browser:
 * the DOM stays as it is. Without them, in an old browser, nothing is marked.
 */
export class HitMarks {
  private readonly texts = new Set<MarkedText>();
  private marks = NO_MARKS;

  /** The text of a page, from 0, is in the DOM, complete. Returns what to call when it goes away. */
  add(index: number, container: HTMLElement): () => void {
    if (!isSupported()) {
      return () => undefined;
    }
    const text: MarkedText = {
      index,
      container,
      pieces: null,
      hits: NO_HITS,
      current: null,
      hitRanges: [],
      currentRanges: [],
    };
    this.texts.add(text);
    this.mark(text, this.marks);
    return () => {
      this.texts.delete(text);
      this.mark(text, NO_MARKS);
    };
  }

  update(marks: Marks): void {
    this.marks = marks;
    this.texts.forEach((text) => this.mark(text, marks));
  }

  private mark(text: MarkedText, { pages, current, isAll }: Marks): void {
    const hits = (isAll && pages[text.index]) || NO_HITS;
    const own = current?.page === text.index + 1 ? current : null;
    if (hits === text.hits && own === text.current) {
      return;
    }
    text.hits = hits;
    text.current = own;
    text.pieces ??= piecesOf(text.container);
    const others = hits.slice(0, MAX_MARKS).filter((hit) => hit !== own);
    const { hitRanges, currentRanges } = text;
    text.hitRanges = rangesOf(text.pieces, others);
    text.currentRanges = rangesOf(text.pieces, own ? [own] : []);
    replaceRanges(HIT, hitRanges, text.hitRanges);
    replaceRanges(CURRENT_HIT, currentRanges, text.currentRanges);
  }
}
