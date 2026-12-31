import { hasSpreads, toScroll, toSpread, type WjPdfScroll, type WjPdfSpread } from './bands';
import type { WjPdfZoom } from './engine';
import { toError, type WjPdfError } from './errors';
import type { WjPdfPointerTool } from './hand-tool';
import { clampScale } from './layout';
import type { WjPdfStatus } from './loader';
import { labelOf, pageNamed } from './page-labels';
import { toRotation, type WjPdfRotation } from './rotation';
import { computed, signal, type Signal, type WritableSignal } from './signals';

/** What the toolbar needs of a viewer: only what every app can use too (D17). */
export interface ToolbarViewer {
  readonly status: Signal<WjPdfStatus>;
  readonly progress: Signal<number | null>;
  readonly page: Signal<number>;
  readonly pageCount: Signal<number>;
  readonly pageLabels: Signal<readonly string[] | null>;
  readonly zoom: WritableSignal<WjPdfZoom>;
  readonly effectiveZoom: Signal<number>;
  readonly scroll: WritableSignal<WjPdfScroll>;
  readonly spread: WritableSignal<WjPdfSpread>;
  readonly rotation: WritableSignal<WjPdfRotation>;
  readonly pointerTool: WritableSignal<WjPdfPointerTool>;
  readonly downloading: Signal<boolean>;
  readonly canGoBack: Signal<boolean>;
  readonly hasNext: Signal<boolean>;
  readonly hasPrevious: Signal<boolean>;
  goTo(page: number): void;
  goToNext(): boolean;
  goToPrevious(): boolean;
  back(): boolean;
  readonly canPresent: Signal<boolean>;
  present(): Promise<boolean>;
  download(fileName?: string, options?: { readonly notes?: boolean }): Promise<boolean>;
}

/** The numbers in the list of zooms, in percent. */
export const ZOOM_PERCENTS: readonly number[] = [50, 75, 100, 125, 150, 200, 300, 400];

/** How much larger one press makes the pages. */
const ZOOM_STEP = 1.2;

const toPercent = (zoom: number) => Math.round(zoom * 100);

/** The rest is a number, also when an app without strict types writes it as a text. */
const isWord = (zoom: number | string): zoom is Exclude<WjPdfZoom, number> =>
  zoom === 'page-width' || zoom === 'page-fit' || zoom === 'auto';

/**
 * The rules of the toolbar, without a framework: what each command does, and when it can. A command
 * says whether it did something, because a button that is off can still be pressed.
 */
export class Toolbar {
  /** What the reader is writing in the page field, or `null` when nothing was written. */
  private readonly draft = signal<string | null>(null);

  readonly isReady = computed(() => this.viewer().status() === 'ready');
  /** To the page before, or to those before when there are some side by side. */
  readonly canGoBack = computed(() => this.viewer().hasPrevious());
  readonly canGoOn = computed(() => this.viewer().hasNext());
  readonly canGoToFirst = computed(() => this.isReady() && this.viewer().page() > 1);
  readonly canGoToLast = computed(() => this.isReady() && this.viewer().page() < this.pageCount());
  /** To the place before a jump. */
  readonly canReturn = computed(() => this.viewer().canGoBack());
  readonly isHand = computed(() => this.viewer().pointerTool() === 'hand');
  readonly scroll = computed(() => toScroll(this.viewer().scroll()));
  readonly spread = computed(() => toSpread(this.viewer().spread()));
  /** In the grid the width decides which pages are side by side, and in the row they all are. */
  readonly canSpread = computed(() => hasSpreads(this.scroll()));
  readonly pageCount = computed(() => this.viewer().pageCount());
  /** The pages have names, which can have letters: the field shows them. */
  readonly hasLabels = computed(() => !!this.viewer().pageLabels()?.length);
  readonly pageText = computed(() => {
    const page = this.viewer().page();
    return this.draft() ?? labelOf(this.viewer().pageLabels(), page) ?? String(page);
  });

  private readonly percent = computed(() => toPercent(this.viewer().effectiveZoom()));
  readonly canZoomOut = computed(() => this.isReady() && this.zoomed(1 / ZOOM_STEP) !== null);
  readonly canZoomIn = computed(() => this.isReady() && this.zoomed(ZOOM_STEP) !== null);
  /** The entry of the list in use: a word, or a percentage. */
  readonly zoomEntry = computed(() => {
    const zoom = this.viewer().zoom();
    return isWord(zoom) ? zoom : String(this.percent());
  });
  /** The percentage in use, when the list does not have it. */
  readonly otherZoom = computed(() => {
    const isInList = isWord(this.viewer().zoom()) || ZOOM_PERCENTS.includes(this.percent());
    return isInList ? null : this.percent();
  });

  readonly canDownload = computed(() => this.isReady() && !this.viewer().downloading());

  /** The document is arriving, to be shown or to be given to the reader. */
  readonly isLoading = computed(
    () => this.viewer().status() === 'loading' || this.viewer().downloading(),
  );
  /** How much of the document has arrived, in percent, or `null` when it is unknown. */
  readonly arrived = computed(() => {
    const progress = this.viewer().progress();
    return progress === null ? null : toPercent(progress);
  });

  constructor(private readonly viewer: Signal<ToolbarViewer>) {}

  goBack(): boolean {
    return this.viewer().goToPrevious();
  }

  goOn(): boolean {
    return this.viewer().goToNext();
  }

  return(): boolean {
    return this.canReturn() && this.viewer().back();
  }

  /** Also without a document: it is a choice for the next one too. */
  toggleHand(): boolean {
    this.viewer().pointerTool.set(this.isHand() ? 'text' : 'hand');
    return true;
  }

  goToFirst(): boolean {
    return this.canGoToFirst() && this.goTo(1);
  }

  goToLast(): boolean {
    return this.canGoToLast() && this.goTo(this.pageCount());
  }

  /** The reader wrote in the page field, which from now does not follow the page. */
  typePage(text: string): void {
    this.draft.set(text);
  }

  /** Puts back the page in the field. */
  cancelPage(): boolean {
    const isChanged = this.draft() !== null;
    this.draft.set(null);
    return isChanged;
  }

  /**
   * Goes to the page in the field, by its name or its number, if the reader changed it and there is
   * such a page. Going to the page in use would move the document to its start, also when the reader
   * only passes with Tab.
   */
  enterPage(): boolean {
    const text = this.draft()?.trim() ?? '';
    this.draft.set(null);
    // Of two pages with this name it would go to the first, from the second too.
    if (!this.isReady() || text === this.pageText()) {
      return false;
    }
    const page = pageNamed(this.viewer().pageLabels(), text) ?? 0;
    const isThere = page >= 1 && page <= this.pageCount();
    return isThere && page !== this.viewer().page() && this.goTo(page);
  }

  zoomOut(): boolean {
    return this.isReady() && this.zoomBy(1 / ZOOM_STEP);
  }

  zoomIn(): boolean {
    return this.isReady() && this.zoomBy(ZOOM_STEP);
  }

  /** The reader took an entry of the list. */
  takeZoom(entry: string): void {
    this.viewer().zoom.set(isWord(entry) ? entry : Number(entry) / 100);
  }

  /** The reader took an entry of the lists of the layout, which are for the next document too. */
  takeScroll(entry: string): void {
    this.viewer().scroll.set(toScroll(entry));
  }

  takeSpread(entry: string): void {
    this.viewer().spread.set(toSpread(entry));
  }

  /** Turns every page clockwise, starting from what the reader sees. */
  turn(degrees: 90 | 270): boolean {
    if (!this.isReady()) {
      return false;
    }
    const { rotation } = this.viewer();
    rotation.set(toRotation(toRotation(rotation()) + degrees));
    return true;
  }

  /** The browser may still refuse: then nothing changes. */
  present(): boolean {
    if (this.isReady()) {
      void this.viewer().present();
    }
    return this.isReady();
  }

  /** Gives the file to the reader, with the notes or without. `failed` hears why it could not. */
  download(fileName: string | null, notes: boolean, failed: (error: WjPdfError) => void): boolean {
    if (!this.canDownload()) {
      return false;
    }
    const result = this.viewer().download(fileName ?? undefined, { notes });
    result.catch((cause: unknown) => failed(toError(cause)));
    return true;
  }

  private goTo(page: number): boolean {
    this.viewer().goTo(page);
    return true;
  }

  private zoomBy(factor: number): boolean {
    const zoom = this.zoomed(factor);
    if (zoom !== null) {
      this.viewer().zoom.set(zoom);
    }
    return zoom !== null;
  }

  /** The zoom after one press, a whole percentage, or `null` at the limit. */
  private zoomed(factor: number): number | null {
    const percent = toPercent(clampScale(this.viewer().effectiveZoom() * factor));
    return percent === this.percent() ? null : percent / 100;
  }
}
