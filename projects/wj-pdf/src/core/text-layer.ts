import type { PDFPageProxy, TextLayer } from 'pdfjs-dist';

import { TIME_LIMIT } from './page-canvas';
import { pageViewport } from './page-viewport';
import type { Drawing } from './render-queue';
import { startTimeLimit } from './time-limit';

export interface TextOptions {
  /** The class of pdf.js, which only the loader imports. */
  readonly TextLayer: typeof TextLayer;
  /** The text is in the DOM. Returns what to call when it goes away. */
  readonly shown?: (container: HTMLElement) => () => void;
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
    // Stopped through the stream: `TextLayer.cancel()` throws where nobody can catch it, when a
    // part of the text has just arrived.
    const source: ReadableStream = page.streamTextContent();
    const textContentSource = source.pipeThrough(new TransformStream(), { signal: stop.signal });
    const layer = new options.TextLayer({ textContentSource, container, viewport });
    // pdf.js never answers when it fails between two parts of the text: the time limit still counts.
    const stopped = new Promise<never>((_, reject) =>
      stop.signal.addEventListener('abort', () => reject(stop.signal.reason), { once: true }),
    );
    await Promise.race([layer.render(), stopped]);
    if (!isRemoved) {
      host.append(container);
      gone = options.shown?.(container) ?? gone;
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
