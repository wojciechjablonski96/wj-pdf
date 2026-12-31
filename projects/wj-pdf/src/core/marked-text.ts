import type { PDFPageProxy } from 'pdfjs-dist';

export type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;
export type TextItem = Extract<TextContent['items'][number], { str: string }>;

/** What pdf.js really sends of a mark: its types do not say it all. */
interface MarkItem {
  readonly type: string;
  readonly id?: string | null;
  readonly tag?: string | null;
}

/** The most marks of a page. Over it, nothing is known of what is what (A7). */
export const MAX_MARKS = 100_000;

/** On a piece that is in no mark, and on a mark that is in no other. */
const NONE = -1;

interface Mark {
  /** What the structure of the file calls it by. */
  readonly id: string | null;
  /** The mark around it, by its position. Always before it. */
  readonly around: number;
  /** Not a part of the document, such as the number at the foot of each page. */
  readonly isDecoration: boolean;
}

/** The marks that the file puts around the pieces of a text. They are complete when the text is. */
export class PageMarks {
  private readonly marks: Mark[] = [];
  /** The innermost mark of each piece, by its position. */
  private readonly pieces: number[] = [];
  /** How many marks have each id. */
  private readonly ids = new Map<string, number>();
  private open = NONE;
  private isLost = false;

  /** The language of the document, as the file writes it. */
  lang: string | null = null;

  /** Whether the structure of the file can say something of this page. */
  get hasIds(): boolean {
    return !this.isLost && this.ids.size > 0;
  }

  /** Whether one mark, and no other, has this id: a form in the page has ids of its own. */
  isOne(id: string): boolean {
    return this.ids.get(id) === 1;
  }

  /** What each piece of the text belongs to: the innermost of its marks that `isKnown`, or `null`. Decoration has none. */
  owners(isKnown: (id: string) => boolean): (string | null)[] {
    // From the outside in: the one around a mark is already there.
    const owners: (string | null)[] = [];
    for (const { id, around, isDecoration } of this.marks) {
      if (isDecoration) {
        owners.push(null);
        continue;
      }
      const isOwner = id !== null && this.isOne(id) && isKnown(id);
      owners.push(isOwner ? id : (owners[around] ?? null));
    }
    return this.pieces.map((mark) => owners[mark] ?? null);
  }

  /** Whether each piece of the text is decoration. */
  decorations(): boolean[] {
    return this.pieces.map((mark) => this.marks[mark]?.isDecoration ?? false);
  }

  /** Takes the marks out of a part of the text. */
  read(items: TextContent['items']): TextItem[] {
    const pieces: TextItem[] = [];
    for (const item of items) {
      if ('str' in item) {
        pieces.push(item);
        this.pieces.push(this.open);
      } else {
        this.readMark(item);
      }
    }
    return pieces;
  }

  private readMark({ type, id = null, tag }: MarkItem): void {
    if (this.isLost) {
      return;
    }
    if (type === 'endMarkedContent') {
      this.open = this.marks[this.open]?.around ?? NONE;
      return;
    }
    if (this.marks.length === MAX_MARKS) {
      this.isLost = true;
      return;
    }
    const isDecoration = tag === 'Artifact' || (this.marks[this.open]?.isDecoration ?? false);
    this.marks.push({ id, around: this.open, isDecoration });
    this.open = this.marks.length - 1;
    if (id !== null) {
      this.ids.set(id, (this.ids.get(id) ?? 0) + 1);
    }
  }
}

/**
 * The text of a page, without the marks of the file, which go in `marks`. The layer and the search both
 * read it from here, so that their pieces are the same (D6). The signal stops it: `TextLayer.cancel()`
 * throws where nobody can catch it, when a part of the text has just arrived. `pieces` gets what the
 * stream gives, for who does not read it.
 */
export function streamText(
  page: PDFPageProxy,
  signal: AbortSignal,
  marks = new PageMarks(),
  pieces?: TextItem[],
): ReadableStream<TextContent> {
  const source: ReadableStream<TextContent> = page.streamTextContent({
    includeMarkedContent: true,
  });
  const withoutMarks = new TransformStream<TextContent, TextContent>({
    // Also a part with nothing left: a style is sent once, with the first text that has it.
    transform: (part, controller) => {
      marks.lang ??= part.lang;
      const items = marks.read(part.items);
      items.forEach((piece) => pieces?.push(piece));
      controller.enqueue({ ...part, items });
    },
  });
  return source.pipeThrough(withoutMarks, { signal });
}
