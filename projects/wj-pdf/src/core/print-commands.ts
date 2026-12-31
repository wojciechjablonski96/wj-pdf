import { toError, type WjPdfError } from './errors';
import type { WjPdfStatus } from './loader';
import type { WjPdfPrintProgress } from './print';
import { computed, linkedSignal, signal, untracked, type Signal } from './signals';

/** What the print command needs of a viewer: only what every app can use too (D17). */
export interface PrintViewer {
  readonly status: Signal<WjPdfStatus>;
  readonly printing: Signal<WjPdfPrintProgress | null>;
  readonly focused: Signal<boolean>;
  print(): Promise<boolean>;
  cancelPrint(): void;
  pagesToPrint(): readonly number[];
}

/** With more pages than these, the reader decides whether it is worth it. */
const MANY_PAGES = 500;

/** How many times a screen reader hears where it is, from the beginning. */
const TIMES = 4;

/** Which page is being prepared, of how many. */
export interface PrintedPage {
  readonly page: number;
  readonly total: number;
}

/**
 * The rules of the print in a toolbar, without a framework. They are about the print that began here:
 * the app that calls `print()` shows its own.
 */
export class PrintCommands {
  /** The print that is going on, with the viewer where it began: the toolbar may get another one. */
  private readonly running = signal<{ readonly viewer: PrintViewer } | null>(null);
  private readonly isDone = signal(false);

  private readonly isReady = computed(() => this.viewer().status() === 'ready');
  private readonly count = computed(() =>
    this.isReady() ? this.viewer().pagesToPrint().length : 0,
  );
  private readonly progress = computed(() => this.running()?.viewer.printing() ?? null);

  readonly canPrint = computed(
    () => this.count() > 0 && !this.running() && !this.viewer().printing(),
  );
  private readonly isMany = computed(() => this.canPrint() && this.count() > MANY_PAGES);
  /** The question ends with its reason, as when the app prints: it must not come back by itself. */
  private readonly isAsked = linkedSignal({ source: this.isMany, computation: () => false });
  /** How many pages the reader is asked about, or `null` when there is no question. */
  readonly question = computed(() => (this.isAsked() ? this.count() : null));
  readonly preparing = computed<PrintedPage | null>(() => {
    const progress = this.progress();
    return progress && pageAfter(progress.done, progress.total);
  });
  /** There is something to show to the reader. */
  readonly isOpen = computed(() => this.question() !== null || this.preparing() !== null);
  /** How much is ready, in percent. */
  readonly percent = computed(() => {
    const progress = this.progress();
    return progress ? Math.round((progress.done / progress.total) * 100) : 0;
  });

  /** What a screen reader hears: the page at the beginning and at each quarter, then the end. */
  readonly spokenPage = computed<PrintedPage | null>(
    () => {
      const progress = this.progress();
      if (!progress) {
        return null;
      }
      const { done, total } = progress;
      const time = Math.floor((done * TIMES) / total);
      return pageAfter(Math.ceil((time * total) / TIMES), total);
    },
    { equal: (a, b) => a?.page === b?.page && a?.total === b?.total },
  );
  /** The pages are ready, and the window of the browser is coming or has been there. */
  readonly isPrepared = computed(
    () => this.isDone() || (this.running() !== null && this.progress() === null),
  );

  constructor(private readonly viewer: Signal<PrintViewer>) {}

  /** Begins, or asks first when the pages are many. `failed` hears why it could not. */
  start(failed: (error: WjPdfError) => void): boolean {
    if (!this.canPrint()) {
      return false;
    }
    if (this.isMany()) {
      this.isAsked.set(true);
    } else {
      this.print(failed);
    }
    return true;
  }

  /** The reader wants all those pages. */
  confirm(failed: (error: WjPdfError) => void): boolean {
    const isAsked = this.question() !== null;
    if (isAsked) {
      this.print(failed);
    }
    return isAsked;
  }

  /** Takes the question away, or stops the print that began here. */
  cancel(): void {
    this.isAsked.set(false);
    const running = untracked(this.running);
    this.running.set(null);
    running?.viewer.cancelPrint();
  }

  /** The question, and what was said, were about a document that is not there any more. */
  forget(): void {
    this.isAsked.set(false);
    this.isDone.set(false);
  }

  private print(failed: (error: WjPdfError) => void): void {
    const viewer = this.viewer();
    const running = { viewer };
    this.isAsked.set(false);
    this.isDone.set(false);
    const result = viewer.print();
    this.running.set(running);
    const end = (isDone: boolean) => {
      // Not when it was stopped here: there may be another one already.
      if (this.running() === running) {
        this.running.set(null);
        this.isDone.set(isDone);
      }
    };
    result.then(end, (cause: unknown) => {
      end(false);
      failed(toError(cause));
    });
  }
}

function pageAfter(done: number, total: number): PrintedPage {
  return { page: Math.min(done + 1, total), total };
}
