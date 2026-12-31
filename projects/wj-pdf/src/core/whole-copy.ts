import type { PDFDocumentProxy } from 'pdfjs-dist';

import { MAX_DOCUMENT } from './document-text';
import { TIME_LIMIT } from './page-canvas';
import { readPage, textOf } from './page-text';
import { joinPages, type SelectedText } from './selected-pages';
import { signal, type Signal } from './signals';
import { startTimeLimit } from './time-limit';

/** After this many pages in a row that did not come in time, no other will. */
const MAX_LATE = 2;
/**
 * In milliseconds, before the end of a copy that has nothing to read. After another that ended in the
 * same way, a screen reader says it only when the words have been away.
 */
const PAUSE = 100;

/** What the reader is told of a copy of the whole document. */
export interface CopyState {
  readonly isRunning: boolean;
  /** How many pages have no text in it, or not all. 0 while it runs. */
  readonly missing: number;
}

export interface WholeCopyOptions {
  readonly document: () => PDFDocumentProxy | null;
  /** Settles when the pages in the window are drawn: pdf.js does both. */
  readonly drawn: () => Promise<void>;
  /** A copy was made without the text of this many pages. */
  readonly missing: (count: number) => void;
  /** For each page, in milliseconds. */
  readonly timeLimit?: number;
}

type PageText = { readonly text: string; readonly isWhole: boolean } | 'late' | 'broken';

/**
 * The copy of the whole document. The event of the browser gets at once the text of the pages in the
 * DOM, and that of all the pages takes its place when it is read: the clipboard accepts a promise, but
 * only during the event.
 */
export class WholeCopy {
  private readonly now = signal<CopyState | null>(null);
  private stop: () => void = () => undefined;

  /** `null` when there is nothing to say. */
  readonly state: Signal<CopyState | null> = this.now;

  constructor(private readonly options: WholeCopyOptions) {}

  /** During the `copy` event, which already has the `first` text. */
  start(first: SelectedText): void {
    this.forget();
    const document = this.options.document();
    if (!document) {
      return;
    }
    if (!first.missing) {
      const timer = setTimeout(() => this.end(first), PAUSE);
      this.stop = () => clearTimeout(timer);
      return;
    }
    const stop = new AbortController();
    const { signal } = stop;
    this.stop = () => stop.abort();
    this.now.set({ isRunning: true, missing: 0 });
    // The next copy wins. The one that runs now has already passed here: it is on its way down.
    const listening = { capture: true, signal };
    window.addEventListener('copy', () => this.forget(), listening);
    window.addEventListener('cut', () => this.forget(), listening);
    // What another program copies cannot be seen: it must not be lost. Without the capture, which hears
    // each element that loses the focus.
    window.addEventListener('blur', () => this.end(first), { signal });
    void this.replace(document, first, signal);
  }

  /** The document is closed, or the viewer goes away. */
  forget(): void {
    this.stop();
    this.now.set(null);
  }

  /** Puts the text of all the pages in the place of the first, or leaves the first. */
  private async replace(
    document: PDFDocumentProxy,
    first: SelectedText,
    signal: AbortSignal,
  ): Promise<void> {
    let result = first;
    try {
      const reading = this.read(document, signal).then((all) => {
        if (all.text.length > first.text.length) {
          return all;
        }
        if (all.text === first.text) {
          // The other pages have no text at all: they are not missing.
          result = all;
        }
        throw new Error('The first text is as good.');
      });
      const blob = reading.then(({ text }) => new Blob([text], { type: 'text/plain' }));
      // A browser that refuses does not look at it.
      blob.catch(() => undefined);
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      result = await reading;
    } catch {
      // No clipboard, a refusal, or nothing better: the first text is still there.
    }
    if (!signal.aborted) {
      this.end(result);
    }
  }

  private end({ text, missing }: SelectedText): void {
    this.stop();
    this.now.set(text ? { isRunning: false, missing } : null);
    if (text && missing) {
      this.options.missing(missing);
    }
  }

  private async read(document: PDFDocumentProxy, signal: AbortSignal): Promise<SelectedText> {
    const { drawn, timeLimit = TIME_LIMIT } = this.options;
    const { numPages } = document;
    const texts: string[] = [];
    let length = 0;
    let missing = 0;
    let late = 0;
    let index = 0;
    while (index < numPages && late < MAX_LATE && length < MAX_DOCUMENT) {
      await drawn();
      const page = await readInTime(document, index, timeLimit, signal);
      signal.throwIfAborted();
      late = page === 'late' ? late + 1 : 0;
      if (typeof page === 'object') {
        texts.push(page.text);
        length += page.text.length;
      }
      missing += typeof page === 'object' && page.isWhole ? 0 : 1;
      index++;
    }
    return { text: joinPages(texts), missing: missing + numPages - index };
  }
}

async function readInTime(
  document: PDFDocumentProxy,
  index: number,
  timeLimit: number,
  signal: AbortSignal,
): Promise<PageText> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  let isLate = false;
  const stopTimeLimit = startTimeLimit(timeLimit, () => {
    isLate = true;
    abort();
  });
  signal.addEventListener('abort', abort);
  try {
    signal.throwIfAborted();
    const page = await readPage(document, index, stop.signal);
    return { text: textOf(page).replaceAll('\0', ''), isWhole: !page.isCut };
  } catch {
    return isLate ? 'late' : 'broken';
  } finally {
    stopTimeLimit();
    signal.removeEventListener('abort', abort);
  }
}
