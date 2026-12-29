import type { PDFDocumentProxy, PDFPageProxy, TextLayer } from 'pdfjs-dist';

import type { Size } from './layout';
import { PageCanvas, TIME_LIMIT } from './page-canvas';
import { pageSize } from './page-viewport';
import type { RenderQueue } from './render-queue';
import type { Signal } from './signals';
import { showText } from './text-layer';
import { startTimeLimit } from './time-limit';
import type { Watch } from './watch';

export interface MountOptions {
  readonly queue: RenderQueue;
  /** The scale to draw for, or 0 while it is unknown. */
  readonly scale: Signal<number>;
  /** Whether the page is near the window. If not, a selection keeps it, and only its text is needed. */
  readonly isNear: Signal<boolean>;
  readonly watch: Watch;
  /**
   * Whether the document is still the open one. Closing it rejects the pages that wait, before
   * anybody has the time to unmount them.
   */
  readonly isOpen: () => boolean;
  /** The size of the page, also when it arrives after the page was unmounted. */
  readonly sized: (size: Size) => void;
  /** The page is not drawn until now. Told once; the page may still be drawn later. */
  readonly failed: (cause: unknown) => void;
  readonly TextLayer: typeof TextLayer;
  /** The text of the page cannot be read. Its drawing stays. */
  readonly textFailed: (cause: unknown) => void;
  /** In milliseconds: for the page to arrive, for each drawing, and for the text. */
  readonly timeLimit?: number;
}

/** Draws a page of a document in its host, with its text over it. `index` is from 0. Returns what unmounts the page. */
export function mountPage(
  document: PDFDocumentProxy,
  index: number,
  host: HTMLElement,
  options: MountOptions,
): () => void {
  const { queue, scale, isNear, watch, isOpen, timeLimit = TIME_LIMIT } = options;
  let isMounted = true;
  let isTold = false;
  let release: () => void = () => undefined;

  const failed = (cause: unknown) => {
    if (isMounted && isOpen() && !isTold) {
      isTold = true;
      options.failed(cause);
    }
  };
  const stopTimeLimit = startTimeLimit(timeLimit, () =>
    failed(new Error(`The page did not arrive in ${timeLimit / 1000} seconds.`)),
  );
  const show = (page: PDFPageProxy) => {
    if (!isOpen()) {
      return;
    }
    options.sized(pageSize(page));
    if (!isMounted) {
      return;
    }
    let isTextStarted = false;
    const startText = () => {
      isTextStarted = true;
      return showText(page, host, {
        TextLayer: options.TextLayer,
        failed: (cause) => {
          if (isOpen()) {
            options.textFailed(cause);
          }
        },
        timeLimit,
      });
    };
    let removeText: (() => void) | null = null;
    // After the first drawing, which the reader waits for. A page that cannot be drawn has a text too.
    const ended = () => {
      if (isMounted && !isTextStarted) {
        // It may still wait in the queue, since the page was far.
        removeText?.();
        removeText = startText().cancel;
      }
    };
    const canvas = new PageCanvas(host, page, queue, { kind: 'page', failed, ended, timeLimit });
    const change = () => ({ isNear: isNear(), scale: scale() });
    const stopWatch = watch(change, (now) => {
      if (!now.isNear) {
        canvas.destroy();
        removeText ??= queue.add({ kind: 'text', index, start: startText });
      } else if (now.scale > 0) {
        canvas.draw(now.scale);
      }
    });
    release = () => {
      stopWatch();
      removeText?.();
      canvas.destroy();
    };
  };

  document
    .getPage(index + 1)
    .finally(stopTimeLimit)
    .then(show)
    .catch(failed);

  return () => {
    isMounted = false;
    stopTimeLimit();
    release();
    release = () => undefined;
  };
}
