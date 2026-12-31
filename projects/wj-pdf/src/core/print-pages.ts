import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';

import type { OpenFile } from './document-data';
import { drawInTime } from './draw-in-time';
import { WjPdfError } from './errors';
import type { LayersLook } from './file-layers';
import type { WjPdfNote } from './note-types';
import { printedNotes, type PrintedNotes } from './notes-pdf';
import { canvasSize, createCanvas, release } from './page-canvas';
import { pageSize, pageViewport } from './page-viewport';
import { Sheets, type Sheet } from './print-sheets';
import type { Drawing, RenderQueue } from './render-queue';
import { startTimeLimit, TIME_LIMIT } from './time-limit';
import { unlessAborted } from './unless-aborted';

/** `AnnotationMode.ENABLE_STORAGE` of pdf.js: what is in the storage is drawn too. */
const WITH_STORAGE = 3;

/** Dots in an inch, at a zoom of 1. */
const DOTS = 96;

export interface PrintPagesOptions {
  readonly file: OpenFile & { readonly document: PDFDocumentProxy };
  /** From 1. They are all in the document. */
  readonly pages: readonly number[];
  /** In dots for each inch. */
  readonly resolution: number;
  readonly notes: readonly WjPdfNote[];
  readonly layers: LayersLook;
  readonly queue: RenderQueue;
  /** Nobody wants the sheets any more. */
  readonly stopped: AbortSignal;
  /** Takes a sheet. The next one is drawn when it settles. */
  readonly keep: (sheet: Sheet) => Promise<void>;
  /** A page, from 1, cannot be printed, and so nothing is. */
  readonly failed: (page: number, cause: unknown) => void;
  readonly warn?: (message: string) => void;
  /** In milliseconds, for a page to arrive, and then to be drawn. */
  readonly timeLimit?: number;
}

/**
 * Draws the pages for the paper, one after the other. It fails when a page cannot be drawn, because a
 * document without a page would look whole, and as soon as it is stopped.
 */
export async function printPages(options: PrintPagesOptions): Promise<void> {
  const printer = new Printer(options);
  try {
    await printer.print();
  } finally {
    printer.destroy();
  }
}

type SheetsOptions = Omit<PrintPagesOptions, 'keep'> & {
  /** How many sheets are ready. */
  readonly done: (count: number) => void;
};

/** The sheets of the pages, ready for the window. It fails like `printPages`, and leaves nothing behind. */
export async function prepareSheets({ done, ...options }: SheetsOptions): Promise<Sheets> {
  const sheets = new Sheets();
  let count = 0;
  const keep = async (sheet: Sheet) => {
    await sheets.add(sheet);
    count += 1;
    done(count);
  };
  try {
    await printPages({ ...options, keep });
  } catch (cause) {
    sheets.dispose();
    throw cause;
  }
  return sheets;
}

class Printer {
  /** The same for all the pages: the memory of many canvases goes away late. */
  private canvas: HTMLCanvasElement | null = null;

  constructor(private readonly options: PrintPagesOptions) {}

  async print(): Promise<void> {
    const { pages, keep, failed, stopped } = this.options;
    for (const number of pages) {
      stopped.throwIfAborted();
      const sheet = await this.sheetOf(number).catch((cause: unknown) => {
        if (!stopped.aborted) {
          failed(number, cause);
        }
        throw cause;
      });
      await unlessAborted(stopped, keep(sheet));
    }
  }

  destroy(): void {
    release(this.canvas);
    this.canvas = null;
  }

  private async sheetOf(number: number): Promise<Sheet> {
    const { file, notes, stopped, warn } = this.options;
    const page = await this.pageOf(number);
    // pdf.js sends all that it gets with every page, so each gets its own.
    const here = notes.filter((note) => note.page === number);
    const printed = await unlessAborted(stopped, printedNotes(file, here, warn));
    return { ...pageSize(page), picture: await this.pictureOf(page, printed) };
  }

  /** Out of the queue: a slow network must not stop the other drawings. */
  private async pageOf(number: number): Promise<PDFPageProxy> {
    const { file, stopped, timeLimit = TIME_LIMIT } = this.options;
    let stopTimeLimit: () => void = () => undefined;
    const late = new Promise<never>((_, reject) => {
      stopTimeLimit = startTimeLimit(timeLimit, () =>
        reject(
          new WjPdfError(
            'network',
            new Error(`The page did not arrive in ${timeLimit / 1000} seconds.`),
          ),
        ),
      );
    });
    try {
      return await unlessAborted(stopped, Promise.race([file.document.getPage(number), late]));
    } finally {
      stopTimeLimit();
    }
  }

  private async pictureOf(page: PDFPageProxy, notes: PrintedNotes): Promise<Blob> {
    const { queue, stopped } = this.options;
    const index = page.pageNumber - 1;
    let remove: () => void = () => undefined;
    const picture = new Promise<Blob>((resolve, reject) => {
      const start = () => this.draw(() => this.render(page, notes), resolve, reject);
      remove = queue.add({ kind: 'print', index, start });
    });
    try {
      return await unlessAborted(stopped, picture);
    } finally {
      remove();
    }
  }

  private draw(
    begin: () => RenderTask,
    done: (picture: Promise<Blob>) => void,
    failed: (cause: unknown) => void,
  ): Drawing {
    let isCancelled = false;
    const drawing = drawInTime({
      begin,
      beforeSecond: () => this.destroy(),
      isStopped: () => isCancelled,
      timeLimit: this.options.timeLimit,
    });
    const run = async () => {
      try {
        await drawing.promise;
        // It copies the canvas at once, and the pages of the screen need not wait for the rest.
        done(toPicture(this.canvas!));
        return true;
      } catch (cause) {
        // Something may still be written on it.
        this.destroy();
        if (!isCancelled) {
          failed(cause);
        }
        // For the queue: one that was interrupted is drawn again.
        return !isCancelled;
      }
    };
    const cancel = () => {
      isCancelled = true;
      drawing.cancel();
    };
    return { promise: run(), cancel };
  }

  private render(page: PDFPageProxy, notes: PrintedNotes): RenderTask {
    const size = canvasSize(page, this.options.resolution / DOTS);
    // A new size also makes it empty.
    this.canvas = Object.assign(this.canvas ?? createCanvas(size), size);
    // With this intent pdf.js frees by itself what it knows of the page.
    return page.render({
      canvas: this.canvas,
      viewport: pageViewport(page, size.width / pageViewport(page, 1).width),
      intent: 'print',
      annotationMode: WITH_STORAGE,
      printAnnotationStorage: notes,
      // Without choices the paper is as the file says, which may not be as the screen.
      optionalContentConfigPromise: this.options.layers.config?.('print'),
    });
  }
}

function toPicture(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((picture) =>
      picture ? resolve(picture) : reject(new Error('The browser could not make the picture.')),
    );
  });
}
