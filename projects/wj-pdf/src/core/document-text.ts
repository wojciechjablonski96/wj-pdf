import type { PDFDocumentProxy } from 'pdfjs-dist';

import { foldText, type FoldedText } from './folded-text';
import { TIME_LIMIT } from './page-canvas';
import { MAX_TEXT, readPage, textOf } from './page-text';
import { RemainingPages } from './remaining-pages';
import { startTimeLimit } from './time-limit';

const NO_TEXT = foldText('');

/**
 * The most characters kept of a document, for its memory: about ten thousand full pages. Many pages of a
 * small file can have the same long text.
 */
export const MAX_DOCUMENT = 30_000_000;

/** The text of a document, read one page at a time, in the order that its owner wants. */
export class DocumentText {
  private readonly texts: FoldedText[] = [];
  private readonly remaining: RemainingPages;
  private stopReading: () => void = () => undefined;
  /** The pages that could not be read, or not whole. */
  private readonly partial = new Set<number>();
  private length = 0;
  private hasGivenUp = false;

  /** The pages that are read, from 0, in the order in which they came. One that failed is empty. */
  readonly read: number[] = [];

  /** `timeLimit` is in milliseconds, for each page. */
  constructor(
    readonly document: PDFDocumentProxy,
    private readonly timeLimit = TIME_LIMIT,
  ) {
    this.remaining = new RemainingPages(document.numPages);
  }

  /** How many pages could not be read, or not whole. */
  get missing(): number {
    const unread = this.isLost ? this.document.numPages - this.read.length : 0;
    return this.partial.size + unread;
  }

  /** Nothing more arrives, or there is no room for it: nothing more is asked for. */
  get isLost(): boolean {
    return this.hasGivenUp || this.length >= MAX_DOCUMENT;
  }

  /** Whether `missing` does not count a page that is read. */
  isWhole(index: number): boolean {
    return !this.partial.has(index);
  }

  /** Of a page that is read. */
  textOf(index: number): FoldedText {
    return this.texts[index];
  }

  /** The nearest page to read from `start` on, and then around. `null` when there is none. */
  nextToRead(start: number, direction: 1 | -1): number | null {
    return this.isLost ? null : this.remaining.from(start, direction);
  }

  /** The connection may be back. */
  tryAgain(): void {
    this.hasGivenUp = false;
  }

  /** Reads a page. It never fails: `missing` says how it went. */
  async load(index: number): Promise<void> {
    const stop = new AbortController();
    let isStopped = false;
    this.stopReading = () => {
      isStopped = true;
      stop.abort();
    };
    const stopTimeLimit = startTimeLimit(this.timeLimit, () => {
      this.hasGivenUp = true;
      this.stopReading();
    });
    try {
      const page = await readPage(this.document, index, stop.signal);
      const text = foldText(textOf(page), MAX_TEXT);
      this.texts[index] = text;
      this.length += text.text.length;
      if (page.isCut || text.isCut) {
        this.partial.add(index);
      }
    } catch {
      if (!isStopped) {
        this.partial.add(index);
        this.texts[index] = NO_TEXT;
      }
    } finally {
      stopTimeLimit();
    }
    if (!isStopped) {
      this.read.push(index);
      this.remaining.remove(index);
    }
  }

  /** The document is closed. */
  close(): void {
    this.stopReading();
  }
}
