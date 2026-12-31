import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';

import { drawInTime } from './draw-in-time';
import { AS_IN_FILE, type LayersLook } from './file-layers';
import type { Size } from './layout';
import { pageViewport } from './page-viewport';
import type { Drawing, RenderJob, RenderQueue } from './render-queue';

/** Pixels in a canvas (D9). A cautious guess, until an iPhone is measured (#1). */
export const MAX_CANVAS_PIXELS = 16_000_000;

/** The longest side of a canvas in Firefox; the other browsers allow more. */
const MAX_CANVAS_SIDE = 32_767;

export interface PageCanvasOptions {
  readonly kind: Exclude<RenderJob['kind'], 'text' | 'print'>;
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

/** What tells a drawing from another one of the same page. */
interface Look {
  readonly size: Size;
  readonly layers: LayersLook;
}

/**
 * The drawing of one page, which fills its host. The host has the size of the page at the current
 * zoom, so an old drawing is stretched until the new one takes its place (D6).
 */
export class PageCanvas {
  private shown: HTMLCanvasElement | null = null;
  /** The look of `shown`, when it is finished. */
  private finished: Look | null = null;
  private pending: { readonly look: Look; readonly cancel: () => void } | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly page: PDFPageProxy,
    private readonly queue: RenderQueue,
    private readonly options: PageCanvasOptions,
  ) {}

  /** Asks for a drawing. `scale` is the zoom by the pixel ratio of the screen. */
  draw(scale: number, layers = AS_IN_FILE): void {
    const look = { size: canvasSize(this.page, scale, this.options.maxPixels), layers };
    if (this.pending && isSame(this.pending.look, look)) {
      return;
    }
    this.cancel();
    if (this.finished && isSame(this.finished, look)) {
      return;
    }
    const cancel = this.queue.add({
      kind: this.options.kind,
      index: this.page.pageNumber - 1,
      start: () => this.start(look),
    });
    this.pending = { look, cancel };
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

  private start(look: Look): Drawing {
    if (this.page.destroyed) {
      // The document was closed while the job waited: pdf.js might never answer.
      return { promise: Promise.resolve(), cancel: () => undefined };
    }
    let isCancelled = false;
    let canvas: HTMLCanvasElement | null = null;
    // pdf.js also stops the drawing by itself, when the document is closed. There is nobody to tell.
    const isStopped = () => isCancelled || this.page.destroyed;

    const drawing = drawInTime({
      begin: () => {
        canvas = createCanvas(look.size);
        return this.render(canvas, look.layers);
      },
      beforeSecond: () => this.discard(canvas),
      isStopped,
      timeLimit: this.options.timeLimit,
    });
    const run = async () => {
      try {
        await drawing.promise;
        if (!isCancelled) {
          this.show(canvas);
          this.finished = look;
          this.pending = null;
          this.options.ended?.();
        }
      } catch (cause) {
        if (!isCancelled) {
          this.discard(canvas);
          this.pending = null;
          if (!isStopped()) {
            this.options.failed(cause);
            this.options.ended?.();
          }
        }
      }
      // For the queue: one that was interrupted is drawn again.
      return !isCancelled;
    };

    const cancel = () => {
      isCancelled = true;
      drawing.cancel();
      // An unfinished first drawing stays in view: it is better than a white page.
      if (canvas !== this.shown) {
        release(canvas);
      }
    };
    return { promise: run(), cancel };
  }

  private render(canvas: HTMLCanvasElement, layers: LayersLook): RenderTask {
    const { width } = pageViewport(this.page, 1);
    // An unfinished thumbnail would be a white paper, and a page may interrupt it.
    const isInFrames = !this.shown && this.options.kind === 'page';
    const task = this.page.render({
      canvas,
      viewport: pageViewport(this.page, canvas.width / width),
      partialFrames: isInFrames,
      optionalContentConfigPromise: layers.config?.('display'),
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

/** The size of the drawing of a page, in pixels: smaller than asked when a canvas could not hold it. */
export function canvasSize(page: PDFPageProxy, scale: number, maxPixels = MAX_CANVAS_PIXELS): Size {
  const { width, height } = pageViewport(page, scale);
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

export function createCanvas({ width, height }: Size): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
  return canvas;
}

/** The memory goes at once: Safari waits for the garbage collector otherwise. */
export function release(canvas: HTMLCanvasElement | null): void {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
  }
}

function isSame(a: Look, b: Look): boolean {
  return (
    a.size.width === b.size.width &&
    a.size.height === b.size.height &&
    a.layers.key === b.layers.key
  );
}
