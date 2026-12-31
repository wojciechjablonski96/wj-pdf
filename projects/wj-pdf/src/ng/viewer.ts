import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  isDevMode,
  model,
  output,
  viewChild,
  ViewEncapsulation,
  type Signal,
} from '@angular/core';

import type { WjPdfScroll, WjPdfSpread } from '../core/bands';
import type { LoaderConfig } from '../core/config';
import {
  Engine,
  type EngineEvents,
  type WjPdfGoToOptions,
  type WjPdfLoaded,
  type WjPdfPageFailed,
  type WjPdfPageSize,
  type WjPdfPlace,
  type WjPdfZoom,
} from '../core/engine';
import type { WjPdfError } from '../core/errors';
import type { WjPdfAttachment } from '../core/attachments';
import type { WjPdfFileLayerEntry } from '../core/file-layers';
import type { WjPdfFileProperties } from '../core/file-properties';
import type { WjPdfFileSignature } from '../core/file-signatures';
import type { WjPdfPointerTool } from '../core/hand-tool';
import type { WjPdfPasswordRequest, WjPdfSource, WjPdfStatus } from '../core/loader';
import type { WjPdfNotes } from '../core/notes';
import type { WjPdfDocumentOutline } from '../core/outline';
import type { WjPdfPageColors } from '../core/page-colors';
import { labelOf } from '../core/page-labels';
import type { WjPdfPrinted, WjPdfPrintOptions, WjPdfPrintProgress } from '../core/print';
import type { WjPdfRotation } from '../core/rotation';
import type { WjPdfSearch } from '../core/search';
import { injectLocale } from './locale';
import { PageHost } from './page-host';
import { warnWhen, WJ_PDF_CONFIG } from './provide';
import { injectDefaults, injectViewerTexts } from './texts';
import { watchIn } from './watch';

function injectConfig(): LoaderConfig {
  const config = inject(WJ_PDF_CONFIG, { optional: true });
  if (!config) {
    // In production the error of Angular would not say what is missing.
    throw new Error('wj-pdf-viewer needs provideWjPdf() in the providers of the app.');
  }
  return { ...config, warn: warnWhen(isDevMode()) };
}

/**
 * Shows a PDF document. It needs `provideWjPdf()`, and a height given by the app: it has none of
 * its own.
 */
@Component({
  selector: 'wj-pdf-viewer',
  imports: [PageHost],
  templateUrl: './viewer.html',
  styleUrl: '../core/viewer.css',
  // The styles are shared with the viewers of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-viewer', '[class.wj-pdf-presenting]': 'engine.presenting()' },
})
export class WjPdfViewer {
  private readonly defaults = injectDefaults();

  /** The document: its address, its bytes, or a request with headers. `null` closes it. */
  readonly src = input<WjPdfSource | null>(null);
  /** The password of the document, when the app knows it. */
  readonly password = input<string | null>(null);
  /** The page at the top of the window, from 1. */
  readonly page = model(1);
  /** The zoom, which the reader changes with Ctrl and the wheel. Bind it both ways to have zoom controls. */
  readonly zoom = model<WjPdfZoom>(this.defaults().zoom ?? 'page-width');
  /**
   * How the pages follow each other: one under the other, all in one row, in a grid with as many side by
   * side as fit, or one page at a time, that the reader turns with the keys, the wheel or a finger.
   */
  readonly scroll = model<WjPdfScroll>(this.defaults().scroll ?? 'vertical');
  /**
   * Whether the pages are in pairs, as in an open book, and which ones are on the left: `odd` has pages 1
   * and 2 together, `even` leaves page 1 alone, as a cover. It counts when `scroll` is `vertical` or
   * `page`.
   */
  readonly spread = model<WjPdfSpread>(this.defaults().spread ?? 'none');
  /** Turns every page, clockwise, on top of the rotation written in the file. The toolbar changes it. */
  readonly rotation = model<WjPdfRotation>(0);
  /** Whether Ctrl and the wheel, or a pinch on a touchpad, zoom the document and not the whole app. */
  readonly wheelZoom = input(true);
  /**
   * Whether the web addresses written in the text are links too, where the file has none. What is absent
   * here comes from `defaults` of `provideWjPdf()`, and they are not links without it.
   */
  readonly textLinks = input<boolean | undefined>();
  /**
   * What the main button of the mouse does on the pages: selects the text, or moves the document as a
   * hand does. A finger always moves it. The toolbar changes it.
   */
  readonly pointerTool = model<WjPdfPointerTool>(this.defaults().pointerTool ?? 'text');
  /**
   * The colours of the pages on the screen, such as light letters on a dark paper. With `null` they are
   * those of the file. What is absent here comes from `defaults` of `provideWjPdf()`. The prints and the
   * saved files keep the colours of the file.
   */
  readonly pageColors = input<WjPdfPageColors | null | undefined>();
  /** The name of the document for screen readers, such as its title. Without one it is "PDF document". */
  readonly label = input<string | null>(null);

  /**
   * What `print()` prints, and how, where its own options say nothing. What is absent here too comes from
   * `defaults` of `provideWjPdf()`.
   */
  readonly printOptions = input<WjPdfPrintOptions | null>(null);

  /** The document is open. */
  readonly loaded = output<WjPdfLoaded>();
  /** The document could not be opened. */
  readonly failed = output<WjPdfError>();
  /** The document needs a password, or the one it got was wrong. */
  readonly passwordRequired = output<WjPdfPasswordRequest>();
  /** A page could not be drawn. The others go on, but a print stops. */
  readonly pageFailed = output<WjPdfPageFailed>();
  /** The print window was asked for. The browser does not tell whether something was printed. */
  readonly printed = output<WjPdfPrinted>();

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  private readonly events: EngineEvents = {
    pageChanged: (page) => this.page.set(page),
    zoomChanged: (zoom) => this.zoom.set(zoom),
    loaded: (event) => this.loaded.emit(event),
    failed: (error) => this.failed.emit(error),
    passwordRequired: (request) => this.passwordRequired.emit(request),
    pageFailed: (event) => this.pageFailed.emit(event),
    printed: (event) => this.printed.emit(event),
  };

  /** @internal */
  protected readonly engine = new Engine(injectConfig(), watchIn(inject(Injector)), this.events);

  /** @internal */
  protected readonly texts = injectViewerTexts();
  private readonly numbers = new Intl.NumberFormat(injectLocale());

  /** @internal */
  protected readonly copyText = computed(() => {
    const copy = this.engine.copy();
    const { copying, copied, copiedPart } = this.texts();
    if (!copy) {
      return '';
    }
    if (copy.isRunning) {
      return copying;
    }
    return copy.missing ? copiedPart(this.format(copy.missing)) : copied;
  });

  /** @internal */
  protected readonly noteText = computed(() => {
    const said = this.engine.notes.said();
    // A screen reader says only what is new: a space that is not seen makes the same words new.
    return said ? this.texts()[said.what] + (said.count % 2 ? '' : '\u00a0') : '';
  });

  /** @internal */
  protected readonly turnText = computed(() => {
    const { first, end } = this.engine.turned();
    const pages = Array.from({ length: end - first }, (_, index) => first + index + 1);
    if (pages.length === 2 && !this.pageLabels()?.length) {
      const [left, right] = pages.map((page) => this.format(page));
      return this.texts().documentPages(left, right, this.format(this.pageCount()));
    }
    return pages.map((page) => this.pageName(page)).join('. ');
  });

  readonly status: Signal<WjPdfStatus> = this.engine.status;
  /** Why the document could not be opened. */
  readonly error: Signal<WjPdfError | null> = this.engine.error;
  /** 0 until the document is open. */
  readonly pageCount: Signal<number> = this.engine.pageCount;
  /** How much of the file has arrived, from 0 to 1, or `null` when it is unknown. */
  readonly progress: Signal<number | null> = this.engine.progress;
  /** The zoom in use, where 1 is 100 %, also when `zoom` is a word. */
  readonly effectiveZoom: Signal<number> = this.engine.effectiveZoom;
  /**
   * The place that the reader sees, for `goTo()`: to save it, and to come back to it later. `null` without
   * a document.
   */
  readonly place: Signal<WjPdfPlace | null> = this.engine.readerPlace;
  /** Whether there is a page after those that are side by side: see `goToNext()`. */
  readonly hasNext: Signal<boolean> = this.engine.hasNext;
  readonly hasPrevious: Signal<boolean> = this.engine.hasPrevious;
  /** Whether there is a place to go back to: see `back()`. */
  readonly canGoBack: Signal<boolean> = this.engine.canGoBack;
  /** A download is on its way: the file is given to the reader when all of it has arrived. */
  readonly downloading: Signal<boolean> = this.engine.downloading;
  /** How many pages are ready for the print window, or `null` when none is being prepared. */
  readonly printing: Signal<WjPdfPrintProgress | null> = this.engine.printing;
  /**
   * Whether the pages are on the whole screen, one at a time. Meanwhile `page`, `place` and
   * `effectiveZoom` are of what is on the screen: do not save them. The scroll and the zoom of the reader
   * stay as they are.
   */
  readonly presenting: Signal<boolean> = this.engine.presenting;
  /**
   * Whether the browser has the whole screen for the viewer: an iPhone does not. `false` until the viewer
   * is in the page.
   */
  readonly canPresent: Signal<boolean> = this.engine.canPresent;
  /** Whether the focus is in the viewer, for the keys of the app. */
  readonly focused: Signal<boolean> = this.engine.focused;
  /** What the file says of itself. `null` until it is read, just after the first page, as the next three. */
  readonly properties: Signal<WjPdfFileProperties | null> = this.engine.details.properties;
  /**
   * The names of the pages, such as "iv", one for each page: an empty text where there is none. The list is
   * empty when they say no more than the numbers. `goTo()` and `page` are always about the numbers.
   */
  readonly pageLabels: Signal<readonly string[] | null> = this.engine.details.pageLabels;
  /** The digital signatures, as the file tells them: **nothing of them is checked**. */
  readonly fileSignatures: Signal<readonly WjPdfFileSignature[] | null> =
    this.engine.details.signatures;
  /** The files that are inside the document. The list is empty when there is none, or it cannot be read. */
  readonly attachments: Signal<readonly WjPdfAttachment[] | null> = this.engine.details.attachments;
  /**
   * The parts of the pages that the file lets the reader hide, in its order. `null` until they are read,
   * and empty when there is none. The layers of the notes are in `notes.layers`.
   */
  readonly fileLayers: Signal<readonly WjPdfFileLayerEntry[] | null> = this.engine.layers.entries;
  /** The search in the document: what to look for, what is found, and how to go from one to the next. */
  readonly search: WjPdfSearch = this.engine.search;
  /** The table of contents that is in the document. It is read only when `outline.load()` asks for it. */
  readonly outline: WjPdfDocumentOutline = this.engine.outline;
  /** The notes over the document, in layers: how to add, change, save and apply them. */
  readonly notes: WjPdfNotes = this.engine.notes;

  private readonly colors = computed(() => {
    const colors = this.pageColors();
    return colors === undefined ? (this.defaults().pageColors ?? null) : colors;
  });

  constructor() {
    const { engine } = this;
    const destroyRef = inject(DestroyRef);
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    effect(() =>
      engine.update({
        src: this.src(),
        password: this.password(),
        page: this.page(),
        zoom: this.zoom(),
        scroll: this.scroll(),
        spread: this.spread(),
        rotation: this.rotation(),
        wheelZoom: this.wheelZoom(),
        textLinks: this.textLinks() ?? this.defaults().textLinks ?? false,
        pointerTool: this.pointerTool(),
        pageColors: this.colors(),
        // Read when a page gets its links.
        linkToPage: (page) => this.texts().linkToPage(this.format(page)),
        noteLayer: () => this.texts().noteLayer,
        noteKind: (kind) => this.texts()[`${kind}Note`],
        noteTexts: this.texts,
        // Read when a print begins.
        printOptions: () => [this.printOptions(), this.defaults().printOptions],
      }),
    );
    // Neither of these runs on the server.
    afterNextRender(() =>
      destroyRef.onDestroy(engine.attach(this.scroller().nativeElement, nativeElement)),
    );
    afterRenderEffect(() => {
      engine.contentHeight();
      engine.contentWidth();
      engine.pages();
      engine.keepPlace();
    });
  }

  /**
   * Goes to a page, from 1, and to a part of its height, from 0 to 1. With `remember` the reader can go
   * back from there, as from a link.
   */
  goTo(page: number, position?: number, options?: WjPdfGoToOptions): void {
    this.engine.goTo(page, position, options);
  }

  /**
   * Goes to the next page, or to the next pair or line when there are pages side by side. Whether it went
   * there.
   */
  goToNext(): boolean {
    return this.engine.goToNext();
  }

  /** As `goToNext()`, the other way. */
  goToPrevious(): boolean {
    return this.engine.goToPrevious();
  }

  /**
   * Goes back to where the reader was before a jump: of a link, of the table of contents, of the search,
   * or of a `goTo()` that says so. Each call goes one jump further back. Whether it went there.
   */
  back(): boolean {
    return this.engine.back();
  }

  /**
   * The size of a page, from 1, at 100 %, as the reader sees it: turned, when it is. It is that of page 1
   * until the page has arrived. `null` when there is no such page. A template or a `computed` follows it.
   */
  pageSize(page: number): WjPdfPageSize | null {
    return this.engine.pageSize(page);
  }

  /**
   * Selects the whole document, and nothing of the app, as `Ctrl+A` does with the focus in the viewer. A
   * copy then has the text of all the pages.
   */
  selectAll(): void {
    this.engine.selectAll();
  }

  /**
   * Keeps a small drawing of a page, from 1, in an element of the app, one for each element. It is as
   * large as fits there, and follows its size, the rotation and the document; the pages to read are drawn
   * first. The app gives the element its size, a background, and a name for those who do not see it.
   * Returns what takes the drawing away.
   */
  drawThumbnail(page: number, host: HTMLElement): () => void {
    return this.engine.drawThumbnail(page, host);
  }

  /**
   * The bytes of the file, as it was opened, without asking the server for it again. It waits for the
   * whole file, and fails with a `WjPdfError` when nothing more arrives. `null` without a document,
   * or when it is closed meanwhile.
   */
  getData(): Promise<Uint8Array | null> {
    return this.engine.getData();
  }

  /**
   * Gives the file to the reader as a download, whatever the document needed to be opened. Without a
   * name it uses the one in the address. With `notes` it is the file of `notes.toPdf()`, with the notes
   * that are shown. Resolves to whether it did, and fails like `getData`.
   */
  download(fileName?: string, options?: { readonly notes?: boolean }): Promise<boolean> {
    return this.engine.download(fileName, options);
  }

  /**
   * The bytes of an attachment, by its `id` in `attachments`. `null` without a document, when it does
   * not have it, or when it is closed meanwhile. It fails with a `WjPdfError`, whose kind is `password`
   * when the attachment needs one.
   */
  getAttachment(id: string): Promise<Uint8Array | null> {
    return this.engine.getAttachment(id);
  }

  /**
   * Gives an attachment to the reader as a download, with its own name when there is no other one.
   * Resolves to whether it did, and fails like `getAttachment`. **Nothing checks what is in it.**
   */
  downloadAttachment(id: string, fileName?: string): Promise<boolean> {
    return this.engine.downloadAttachment(id, fileName);
  }

  /**
   * Shows a layer of the file or hides it, by its `id` in `fileLayers`: in the pages, in their
   * thumbnails and in the print. In `(loaded)` it is not too early: the pages wait for it. A hidden layer
   * is not a secret: its text is still found and copied.
   */
  setFileLayer(id: string, visible: boolean): void {
    this.engine.layers.set(id, visible);
  }

  /** Shows the layers as the file says. */
  resetFileLayers(): void {
    this.engine.layers.reset();
  }

  /**
   * Prepares the pages and opens the print window of the browser, with nothing of the app on the paper.
   * Resolves to whether the window was asked for: not without a document or a page to print, not while
   * another print of this viewer is being prepared, and not when it is stopped. It fails with a
   * `WjPdfError` when a page cannot be printed.
   */
  print(options?: WjPdfPrintOptions): Promise<boolean> {
    return this.engine.print(options);
  }

  /**
   * Shows the pages on the whole screen, one at a time: call it when the reader presses something, or the
   * browser refuses. Resolves to whether it does: `false` when the browser does not allow it, or there is no
   * document. At the end the reader is back where they were.
   */
  present(): Promise<boolean> {
    return this.engine.present();
  }

  /** Ends the presentation, if any, as the reader does with `Escape`. */
  stopPresenting(): void {
    this.engine.stopPresenting();
  }

  /** Stops the print that is being prepared, if any. Nothing can close the print window. */
  cancelPrint(): void {
    this.engine.cancelPrint();
  }

  /** The pages that `print()` would print with these options, from 1. A template can follow it. */
  pagesToPrint(options?: WjPdfPrintOptions): readonly number[] {
    return this.engine.pagesToPrint(options);
  }

  /** @internal */
  protected pageName(page: number): string {
    const [number, count] = [this.format(page), this.format(this.pageCount())];
    const label = labelOf(this.pageLabels(), page);
    const { namedPage, documentPage } = this.texts();
    return label === null ? documentPage(number, count) : namedPage(label, number, count);
  }

  /** @internal */
  protected format(value: number): string {
    return this.numbers.format(value);
  }
}
