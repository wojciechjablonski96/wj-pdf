import type { PDFPageProxy, TextLayer } from 'pdfjs-dist';

import { languageOf } from './language';
import { PageMarks, streamText, type TextItem } from './marked-text';
import { pageViewport } from './page-viewport';
import type { Drawing } from './render-queue';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

/** The text of a page in the DOM. */
export interface ShownText {
  readonly container: HTMLElement;
  /** One for each piece that the file writes. Those without letters are not in the container. */
  readonly pieces: readonly HTMLElement[];
  /** The same pieces, as the file gives them. pdf.js puts no more than 100,000 in the DOM. */
  readonly items: readonly TextItem[];
  readonly marks: PageMarks;
}

export interface TextOptions {
  /** The class of pdf.js, which only the loader imports. */
  readonly TextLayer: typeof TextLayer;
  /** The text is in the DOM. Returns what to call when it goes away. */
  readonly shown?: (text: ShownText) => () => void;
  /** The text cannot be read. Nothing of it stays. */
  readonly failed: (cause: unknown) => void;
  /** In milliseconds. After it the text counts as failed. */
  readonly timeLimit?: number;
}

/**
 * Puts the text of a page over its drawing, transparent, to be selected. It comes when it is
 * complete, and follows `--wj-pdf-zoom` by itself: a zoom does not make it again.
 * `promise` ends when the text is there or will not come. `cancel` removes it, at any moment, and
 * after that nothing is told.
 */
export function showText(page: PDFPageProxy, host: HTMLElement, options: TextOptions): Drawing {
  const { timeLimit = TIME_LIMIT } = options;
  const container = document.createElement('div');
  const stop = new AbortController();
  let isRemoved = false;
  let gone: () => void = () => undefined;

  const run = async () => {
    const viewport = pageViewport(page, 1);
    container.className = 'wj-pdf-text';
    // pdf.js counts in points, and its scale has the unit of the page inside.
    container.style.setProperty(
      '--total-scale-factor',
      `calc(var(--wj-pdf-zoom) * ${viewport.scale * viewport.userUnit})`,
    );
    const marks = new PageMarks();
    const items: TextItem[] = [];
    const textContentSource = streamText(page, stop.signal, marks, items);
    const layer = new options.TextLayer({ textContentSource, container, viewport });
    // pdf.js never answers when it fails between two parts of the text: the time limit still counts.
    const stopped = new Promise<never>((_, reject) =>
      stop.signal.addEventListener('abort', () => reject(stop.signal.reason), { once: true }),
    );
    await Promise.race([layer.render(), stopped]);
    if (!isRemoved) {
      // Also an empty one: pdf.js has measured the letters so, and not in the language of the app.
      container.lang = languageOf(marks.lang);
      host.append(container);
      gone = options.shown?.({ container, pieces: layer.textDivs, items, marks }) ?? gone;
    }
  };

  const stopTimeLimit = startTimeLimit(timeLimit, () =>
    stop.abort(new Error(`The text was not read in ${timeLimit / 1000} seconds.`)),
  );
  const promise = run()
    .catch((cause: unknown) => {
      if (!isRemoved) {
        options.failed(cause);
      }
    })
    .finally(stopTimeLimit);

  const cancel = () => {
    isRemoved = true;
    stopTimeLimit();
    // While a text is unfinished, pdf.js keeps a canvas in the `body`.
    stop.abort();
    gone();
    gone = () => undefined;
    container.remove();
  };
  return { promise, cancel };
}
