import { toError, WjPdfError } from './errors';
import type { LayersLook } from './file-layers';
import type { WjPdfNote } from './note-types';
import type { PrintPagesOptions } from './print-pages';
import type { Sheets } from './print-sheets';
import { signal, type Signal } from './signals';
import { unlessAborted } from './unless-aborted';

const RESOLUTION = 150;
const MIN_RESOLUTION = 72;
const MAX_RESOLUTION = 300;

/** For a tab that is hidden, where the browser draws nothing. In milliseconds. */
const TIME_TO_DRAW = 100;

/** What to print, and how. */
export interface WjPdfPrintOptions {
  /** From 1, in this order, each of them once. All of them when absent. */
  readonly pages?: readonly number[];
  /** In dots for each inch, from 72 to 300. 150 when absent. */
  readonly resolution?: number;
  /** Whether the notes of the layers that are shown are printed too. They are when absent. */
  readonly notes?: boolean;
}

/** How many pages are ready for the print window. */
export interface WjPdfPrintProgress {
  /** The pages that are ready. */
  readonly done: number;
  /** The pages that will be printed. */
  readonly total: number;
}

/** The print window was asked for. The browser does not tell whether something was printed. */
export interface WjPdfPrinted {
  /** From 1. */
  readonly pages: readonly number[];
}

/** From the one that counts more to the one that counts less. */
type Choices = readonly (WjPdfPrintOptions | null | undefined)[];

type PrintedFile = PrintPagesOptions['file'];

interface PrintOptions {
  readonly queue: PrintPagesOptions['queue'];
  readonly printed: (event: WjPdfPrinted) => void;
  readonly failed: PrintPagesOptions['failed'];
  readonly warn?: (message: string) => void;
  readonly load?: () => Promise<typeof import('./print-pages')>;
}

interface Request {
  readonly pages: readonly number[];
  readonly resolution: number;
  readonly notes: readonly WjPdfNote[];
  /** What to show of the layers of the file: it can still be on its way. */
  readonly layers: Promise<LayersLook>;
}

/** The first that somebody chose: each option is decided alone. A `null`, as JSON may have, is no choice. */
function choose<K extends keyof WjPdfPrintOptions>(
  choices: Choices,
  name: K,
): WjPdfPrintOptions[K] | undefined {
  return choices
    .map((choice) => choice?.[name])
    .find((value) => (value ?? undefined) !== undefined);
}

/** The pages to print of a document that has so many. */
export function pagesToPrint(count: number, choices: Choices): readonly number[] {
  const pages = choose(choices, 'pages');
  if (!pages) {
    return Array.from({ length: count }, (_, index) => index + 1);
  }
  return [...new Set(pages)].filter((page) => Number.isInteger(page) && page >= 1 && page <= count);
}

export function printsNotes(choices: Choices): boolean {
  return choose(choices, 'notes') ?? true;
}

export function printResolution(choices: Choices): number {
  const numbers = choices.map((choice) => choice?.resolution);
  const resolution =
    numbers.find((one) => typeof one === 'number' && !Number.isNaN(one)) ?? RESOLUTION;
  return Math.min(Math.max(resolution, MIN_RESOLUTION), MAX_RESOLUTION);
}

/** Prepares the pages of one viewer for the print window, and opens it. One print at a time. */
export class Print {
  private readonly progress = signal<WjPdfPrintProgress | null>(null);
  /** Until the window has been asked for, which is after `printing` has become `null`. */
  private running: AbortController | null = null;

  /** `null` when no page is being prepared. */
  readonly printing: Signal<WjPdfPrintProgress | null> = this.progress;

  constructor(private readonly options: PrintOptions) {}

  /**
   * Resolves to whether the window was asked for: not when there is nothing to print, when another one
   * is on its way, or when this one is stopped. It fails when a page cannot be printed.
   */
  async start(file: PrintedFile, request: Request): Promise<boolean> {
    if (this.running || !request.pages.length) {
      return false;
    }
    const running = new AbortController();
    const stop = () => this.stop(running);
    this.running = running;
    file.closed.addEventListener('abort', stop);
    try {
      const sheets = await this.prepare(file, request, running.signal);
      if (!sheets) {
        return false;
      }
      sheets.print(file.closed);
    } catch (cause) {
      if (running.signal.aborted) {
        return false;
      }
      throw toError(cause);
    } finally {
      file.closed.removeEventListener('abort', stop);
      this.stop(running);
    }
    this.options.printed({ pages: request.pages });
    return true;
  }

  /** Stops what is being prepared. Nothing can close the window. */
  cancel(): void {
    if (this.running) {
      this.stop(this.running);
    }
  }

  /** Another one can begin at once. */
  private stop(running: AbortController): void {
    running.abort();
    if (this.running === running) {
      this.running = null;
      this.progress.set(null);
    }
  }

  /** `null` when it is stopped at the very end. */
  private async prepare(
    file: PrintedFile,
    request: Request,
    stopped: AbortSignal,
  ): Promise<Sheets | null> {
    const { queue, failed, warn, load = () => import('./print-pages') } = this.options;
    const total = request.pages.length;
    this.progress.set({ done: 0, total });
    const code = load().catch((cause: unknown) => {
      throw new WjPdfError('network', cause);
    });
    const { prepareSheets } = await unlessAborted(stopped, code);
    const done = (count: number) => {
      if (!stopped.aborted) {
        this.progress.set({ done: count, total });
      }
    };
    const layers = await unlessAborted(stopped, request.layers);
    const { pages, resolution, notes } = request;
    const what = { file, pages, resolution, notes, layers };
    const sheets = await prepareSheets({ ...what, queue, stopped, done, failed, warn });
    // Some browsers draw nothing while the window is open: a progress bar would stay behind it.
    if (!stopped.aborted) {
      this.progress.set(null);
      await drawn();
    }
    if (stopped.aborted) {
      sheets.dispose();
      return null;
    }
    return sheets;
  }
}

/** After the browser has drawn what has just changed. */
function drawn(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, TIME_TO_DRAW);
  });
}
