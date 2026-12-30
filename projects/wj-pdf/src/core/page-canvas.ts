import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';

import type { Size } from './layout';
import { pageViewport } from './page-viewport';
import type { Drawing, RenderJob, RenderQueue } from './render-queue';
import { startTimeLimit } from './time-limit';

/** Pixels in a canvas (D9). A cautious guess, until an iPhone is measured (#1). */
export const MAX_CANVAS_PIXELS = 16_000_000;

/** The longest side of a canvas in Firefox; the other browsers allow more. */
const MAX_CANVAS_SIDE = 32_767;

/**
 * How long a drawing may take, in milliseconds. pdf.js waits for ever for data that was lost, or
 * for a worker that died, and the pages after this one would wait too.
 */
export const TIME_LIMIT = 30_000;

export interface PageCanvasOptions {
  readonly kind: Exclude<RenderJob['kind'], 'text'>;
  /** The page cannot be drawn. */
  readonly failed: (cause: unknown) => void;
  /** A drawing is in view, or failed: after `failed`. Not when another one took its place. */
  readonly ended?: () => void;
  /** A drawing came into view, the first frame of one included, or there is none any more. */
  readonly inView?: (isInView: boolean) => void;
  /** Whether somebody else has the page too, and then pdf.js must keep what it knows of it. */
  readonly isShared?: () => boolean;
  readonly maxPixels?: number;
  /** In milliseconds. After it the page counts as failed. */
  readonly timeLimit?: number;
}

/**
 * The drawing of one page, which fills its host. The host has the size of the page at the current
 * zoom, so an old drawing is stretched until the new one takes its place (D6).
 */
export class PageCanvas {
  private shown: HTMLCanvasElement | null = null;
  /** The size of `shown`, when it is finished. */
  private finished: Size | null = null;
  private pending: { readonly size: Size; readonly cancel: () => void } | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly page: PDFPageProxy,
    private readonly queue: RenderQueue,
    private readonly options: PageCanvasOptions,
  ) {}

  /** Asks for a drawing. `scale` is the zoom by the pixel ratio of the screen. */
  draw(scale: number): void {
    const size = this.sizeAt(scale);
    if (this.pending && isSame(this.pending.size, size)) {
      return;
    }
    this.cancel();
    if (this.finished && isSame(this.finished, size)) {
      return;
    }
    const cancel = this.queue.add({
      kind: this.options.kind,
      index: this.page.pageNumber - 1,
      start: () => this.start(size),
    });
    this.pending = { size, cancel };
  }

  /** Frees the memory of the drawing, and what pdf.js keeps of the page (D8). */
  destroy(): void {
    this.cancel();
    this.show(null);
    if (!this.options.isShared?.()) {
      this.page.cleanup();
    }
  }

  /** Asks for nothing more. The drawing there is stays. */
  cancel(): void {
    this.pending?.cancel();
    this.pending = null;
  }

  private sizeAt(scale: number): Size {
    const { width, height } = pageViewport(this.page, scale);
    const { maxPixels = MAX_CANVAS_PIXELS } = this.options;
    const fit = Math.min(
      1,
      Math.sqrt(maxPixels / (width * height)),
      MAX_CANVAS_SIDE / Math.max(width, height),
    );
    return {
      width: Math.max(1, Math.floor(width * fit)),
      height: Math.max(1, Math.floor(height * fit)),
    };
  }

  private start(size: Size): Drawing {
    if (this.page.destroyed) {
      // The document was closed while the job waited: pdf.js might never answer.
      return { promise: Promise.resolve(), cancel: () => undefined };
    }
    let isCancelled = false;
    let task: RenderTask | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let late: Error | null = null;
    // pdf.js also stops the drawing by itself, when the document is closed. There is nobody to tell.
    const isStopped = () => isCancelled || this.page.destroyed;

    const attempt = async () => {
      canvas = createCanvas(size);
      task = this.render(canvas);
      await task.promise;
    };
    const run = async () => {
      const { timeLimit = TIME_LIMIT } = this.options;
      const stopTimeLimit = startTimeLimit(timeLimit, () => {
        late = new Error(`The page was not drawn in ${timeLimit / 1000} seconds.`);
        task?.cancel();
      });
      try {
        await attempt().catch((cause: unknown) => {
          if (late || isStopped() || !task?.isWorkerRendering) {
            throw cause;
          }
          // The render worker may have died. If so, pdf.js now draws on the main thread.
          this.discard(canvas);
          return attempt();
        });
        if (!isCancelled) {
          this.show(canvas);
          this.finished = size;
          this.pending = null;
          this.options.ended?.();
        }
      } catch (cause) {
        if (!isCancelled) {
          this.discard(canvas);
          this.pending = null;
          if (!isStopped()) {
            this.options.failed(late ?? cause);
            this.options.ended?.();
          }
        }
      } finally {
        stopTimeLimit();
      }
      // For the queue: one that was interrupted is drawn again.
      return !isCancelled;
    };

    const cancel = () => {
      isCancelled = true;
      task?.cancel();
      // An unfinished first drawing stays in view: it is better than a white page.
      if (canvas !== this.shown) {
        release(canvas);
      }
    };
    return { promise: run(), cancel };
  }

  private render(canvas: HTMLCanvasElement): RenderTask {
    const { width } = pageViewport(this.page, 1);
    // An unfinished thumbnail would be a white paper, and a page may interrupt it.
    const isInFrames = !this.shown && this.options.kind === 'page';
    const task = this.page.render({
      canvas,
      viewport: pageViewport(this.page, canvas.width / width),
      partialFrames: isInFrames,
    });
    if (isInFrames) {
      // Only the render worker sends frames. On the main thread each slice of an unfinished
      // drawing would also be painted by the browser, so there it is shown when finished (D5).
      task.onFrame = () => this.show(canvas);
    }
    return task;
  }

  /** Puts a canvas in the place of the one before, under the text. */
  private show(canvas: HTMLCanvasElement | null): void {
    if (canvas === this.shown) {
      return;
    }
    release(this.shown);
    this.shown = canvas;
    this.finished = null;
    if (canvas) {
      this.host.prepend(canvas);
    }
    this.options.inView?.(canvas !== null);
  }

  private discard(canvas: HTMLCanvasElement | null): void {
    if (canvas === this.shown) {
      this.show(null);
    } else {
      release(canvas);
    }
  }
}

function createCanvas({ width, height }: Size): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
  return canvas;
}

/** The memory goes at once: Safari waits for the garbage collector otherwise. */
function release(canvas: HTMLCanvasElement | null): void {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
  }
}

function isSame(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height;
}
