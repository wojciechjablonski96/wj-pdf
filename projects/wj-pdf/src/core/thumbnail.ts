import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import type { LayersLook } from './file-layers';
import { turned, type Size } from './layout';
import { PageCanvas } from './page-canvas';
import { ColorFilter, dressPages, type PageColors } from './page-colors';
import { pageSize } from './page-viewport';
import type { RenderQueue } from './render-queue';
import type { WjPdfRotation } from './rotation';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

const HOST = 'wj-pdf-thumbnail';
const FAILED = 'wj-pdf-thumbnail-failed';

/** In milliseconds. A host that only passes by asks for nothing, and the pages to read go first. */
const FIRST_PAUSE = 100;
/** In milliseconds, from the last change of size to a new drawing. */
const NEXT_PAUSE = 150;

/** How much larger the drawing is than what is seen: reduced by the browser, small text is lighter. */
const DETAIL = 2;
const MAX_PIXELS = 1_000_000;

const NO_SIZE: Size = { width: 0, height: 0 };

export interface ThumbnailOptions {
  /** The open one. */
  readonly document: () => PDFDocumentProxy | null;
  readonly rotation: () => WjPdfRotation;
  /** What to show of the layers of the file. `null` while it is not known. */
  readonly layers: () => LayersLook | null;
  /** `null` for the colours of the file. */
  readonly colors: () => PageColors | null;
  readonly queue: RenderQueue;
  /** Whether the viewer has the page too, and then pdf.js must keep what it knows of it. */
  readonly isRead: (index: number) => boolean;
  /** The size of the page, as the file gives it. */
  readonly sized: (index: number, size: Size) => void;
  /** Whether `failed` was told of a page of this document. It is not asked for again. */
  readonly hasFailed: (document: PDFDocumentProxy, index: number) => boolean;
  readonly failed: (document: PDFDocumentProxy, index: number, cause: unknown) => void;
}

/** A page that has arrived, and its place in the host. */
interface Shown {
  readonly page: PDFPageProxy;
  readonly sheet: HTMLElement;
  readonly canvas: PageCanvas;
  /** That of the last drawing asked for, as the next one. */
  scale: number;
  layers: string;
}

/**
 * A small drawing of the page at a position, from 0, for as long as its host needs it: as large as fits
 * in the host, in the middle. It says when to draw; the queue of the viewer says when it is its turn.
 */
export class Thumbnail {
  private readonly observer = new ResizeObserver(([{ contentRect }]) => {
    this.size = contentRect;
    this.update();
  });
  private size = NO_SIZE;
  private open: PDFDocumentProxy | null = null;
  private colors: PageColors | null = null;
  private readonly filter: ColorFilter;
  private shown: Shown | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Stops waiting for a page that was asked for. */
  private forgetPage: (() => void) | null = null;

  constructor(
    private readonly index: number,
    private readonly host: HTMLElement,
    private readonly options: ThumbnailOptions,
  ) {
    this.filter = new ColorFilter(host);
    host.classList.add(HOST);
    this.observer.observe(host);
  }

  /** The document, the rotation, the layers, the colours, the screen or the size may be another. */
  update(): void {
    this.color(this.options.colors());
    const document = this.options.document();
    if (document !== this.open) {
      this.clear();
      this.open = document;
    }
    this.place();
    this.drawLater();
  }

  stop(): void {
    this.observer.disconnect();
    this.clear();
    this.color(null);
    this.host.classList.remove(HOST);
  }

  private color(colors: PageColors | null): void {
    if (colors !== this.colors) {
      this.colors = colors;
      dressPages(this.host, colors);
      this.filter.set(colors);
    }
  }

  private clear(): void {
    clearTimeout(this.timer);
    this.forgetPage?.();
    this.forgetPage = null;
    this.removeSheet();
    this.host.classList.remove(FAILED);
  }

  private removeSheet(): void {
    this.shown?.canvas.destroy();
    this.shown?.sheet.remove();
    this.shown = null;
  }

  private drawLater(): void {
    const { open, index } = this;
    clearTimeout(this.timer);
    if (this.size.width === 0 || this.size.height === 0) {
      this.rest();
      return;
    }
    if (!open || index >= open.numPages || this.forgetPage) {
      return;
    }
    if (this.options.hasFailed(open, index)) {
      // A drawing that is already here is still good.
      this.host.classList.toggle(FAILED, !this.shown);
      return;
    }
    if (!this.options.layers()) {
      // What waits to be drawn may have a layer that nobody should see.
      this.rest();
    }
    const draw = () => (this.shown ? this.draw(this.shown) : this.ask(open));
    this.timer = setTimeout(draw, this.shown ? NEXT_PAUSE : FIRST_PAUSE);
  }

  /** Nobody sees it, or should. The drawing there is stays, for when it is seen again. */
  private rest(): void {
    if (this.shown) {
      this.shown.canvas.cancel();
      this.shown.scale = 0;
    }
  }

  /** Out of the queue: a slow network must not stop the other drawings. */
  private ask(document: PDFDocumentProxy): void {
    let isWanted = true;
    // A document that is closed rejects its pages, before anybody can tell us to stop.
    const isAwaited = () => isWanted && this.options.document() === document;
    const failed = (cause: unknown) => {
      if (isAwaited()) {
        this.forgetPage?.();
        this.forgetPage = null;
        this.fail(document, cause);
      }
    };
    const stopTimeLimit = startTimeLimit(TIME_LIMIT, () =>
      failed(new Error(`The page did not arrive in ${TIME_LIMIT / 1000} seconds.`)),
    );
    this.forgetPage = () => {
      isWanted = false;
      stopTimeLimit();
    };
    document
      .getPage(this.index + 1)
      .finally(stopTimeLimit)
      .then((page) => {
        if (isAwaited()) {
          this.forgetPage = null;
          this.show(document, page);
        }
      })
      .catch(failed);
  }

  private show(document: PDFDocumentProxy, page: PDFPageProxy): void {
    const { host, options, index } = this;
    options.sized(index, pageSize(page));
    const sheet = host.ownerDocument.createElement('div');
    // The app names the page.
    sheet.ariaHidden = 'true';
    host.append(sheet);
    const isShared = () => options.isRead(index);
    const canvas = new PageCanvas(sheet, page, options.queue, {
      kind: 'thumbnail',
      maxPixels: MAX_PIXELS,
      isShared,
      failed: (cause) => this.fail(document, cause),
      // The picture is all we need. A heavy page would hold its images for as long as it is in view.
      ended: () => {
        if (!isShared()) {
          page.cleanup();
        }
      },
    });
    this.shown = { page, sheet, canvas, scale: 0, layers: '' };
    this.place();
    this.draw(this.shown);
  }

  private fail(document: PDFDocumentProxy, cause: unknown): void {
    this.removeSheet();
    this.host.classList.add(FAILED);
    this.options.failed(document, this.index, cause);
  }

  /** At once, with the drawing there is. The canvas is as the file gives it, and its sheet turns. */
  private place(): void {
    if (this.shown && this.size.width > 0) {
      const { page, sheet } = this.shown;
      const zoom = this.zoomOf(page);
      const { width, height } = pageSize(page);
      Object.assign(sheet.style, {
        width: `${width * zoom}px`,
        height: `${height * zoom}px`,
        transform: `translate(-50%, -50%) rotate(${this.options.rotation()}deg)`,
      });
    }
  }

  /** The largest at which the page, as the reader sees it, is all in the host. */
  private zoomOf(page: PDFPageProxy): number {
    const { width, height } = turned(pageSize(page), this.options.rotation());
    return Math.min(this.size.width / width, this.size.height / height);
  }

  /** Only when what there is would be too small, or shows other layers. */
  private draw(shown: Shown): void {
    const scale = this.zoomOf(shown.page) * DETAIL * devicePixelRatio;
    const layers = this.options.layers();
    if (layers && (scale > shown.scale * 1.01 || layers.key !== shown.layers)) {
      shown.scale = scale;
      shown.layers = layers.key;
      shown.canvas.draw(scale, layers);
    }
  }
}
