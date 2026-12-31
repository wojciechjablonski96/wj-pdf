import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import {
  hasPairs,
  spreadBand,
  spreadBands,
  spreadSize,
  toScroll,
  toSpread,
  wrappedBands,
  hasSpreads,
  type WjPdfScroll,
  type WjPdfSpread,
} from './bands';
import type { LoaderConfig } from './config';
import { positionIn, type Target } from './destinations';
import { dataOf, fileNameOf } from './document-data';
import { Download } from './download';
import { DrawScale } from './draw-scale';
import { withoutSecrets, WjPdfError } from './errors';
import { Attachments } from './attachments';
import { FileDetails } from './file-details';
import { FileLayers } from './file-layers';
import { FocusKeeper } from './focus-keeper';
import { FocusWithin } from './focus-within';
import { Follower } from './follower';
import { followHand, type WjPdfPointerTool } from './hand-tool';
import { HitMarks } from './hit-marks';
import {
  bandCount,
  bandLayout,
  bandOf,
  bandWidth,
  clampScale,
  columnLayout,
  contentSize,
  GAP,
  mountedPages,
  pageFitScale,
  wholeScale,
  pageHeight,
  pageCount,
  pageLeft,
  pagesInWindow,
  pageStart,
  pageWidthScale,
  turned,
  type Layout,
  rowLayout,
  type PageRange,
  type Size,
} from './layout';
import {
  Loader,
  type LoadState,
  type ReadyState,
  type WjPdfPasswordRequest,
  type WjPdfSource,
  type WjPdfStatus,
} from './loader';
import { mountPage } from './mounted-page';
import { partOfNote } from './note-shapes';
import type { NewPicture, View } from './new-picture';
import type { WjPdfNote, WjPdfNotePlace } from './note-types';
import { NoteFocus } from './note-focus';
import { followNotes } from './note-input';
import { followTools, isTool } from './note-tools';
import { Notes } from './notes';
import type { NotesView } from './notes-view';
import { PageExchange } from './page-exchange';
import {
  ColorFilter,
  dressPages,
  isSamePageColors,
  readPageColors,
  type PageColors,
  type WjPdfPageColors,
} from './page-colors';
import { isSameNotes, NO_NOTES, notesByPage, showNotes, type NotesPart } from './page-notes';
import { isInside, placeIn, windowOf } from './page-point';
import { placeOf, readPage, type PagePart, type ReadPage } from './page-text';
import { pageSize, pageViewport } from './page-viewport';
import { Outline } from './outline';
import { Part } from './part';
import { Place, type Anchor, type ScrollPosition } from './place';
import { Places } from './places';
import { keepTab } from './keep-tab';
import { Presentation } from './presentation';
import {
  pagesToPrint,
  Print,
  printResolution,
  printsNotes,
  type WjPdfPrinted,
  type WjPdfPrintOptions,
  type WjPdfPrintProgress,
} from './print';
import { RenderQueue } from './render-queue';
import { isUpwards, toRotation, type WjPdfRotation } from './rotation';
import { Search, type WjPdfHit } from './search';
import { isAllSelected, selectAll } from './select-all';
import { NO_PAGES } from './selected-pages';
import { dropSelection, followSelection, isOnNoteBar } from './selection';
import { SideScroll } from './side-scroll';
import { batch, computed, signal, untracked, type Signal } from './signals';
import type { NoteTexts } from './texts';
import { copyOf, isSameSource } from './source';
import { followTab } from './tab-order';
import { followTurns, type TurnStep } from './turn-pages';
import { Thumbnails } from './thumbnails';
import type { Watch } from './watch';
import { wheelAcross } from './wheel-across';
import { wheelZoom } from './wheel-zoom';
import { WholeCopy, type CopyState } from './whole-copy';

/**
 * 1 is 100 %. `'page-width'` fills the width of the window with page 1, or with two pages as wide as it
 * when they are side by side. `'page-fit'` shows the whole current page, and the one beside it; when the
 * scroll is `'wrapped'`, a page as large as page 1. `'auto'` is `'page-width'`, but never more than 125 %.
 */
export type WjPdfZoom = number | 'page-width' | 'page-fit' | 'auto';

/** Where the reader is: what `goTo` needs to come back. */
export interface WjPdfPlace {
  /** From 1. */
  readonly page: number;
  /** The part of the height of the page, from 0 to 1, as the page is turned now. */
  readonly position: number;
}

/** How `goTo` moves the reader. */
export interface WjPdfGoToOptions {
  /** Whether `back()` returns from here, as from a link. `false` by default. */
  readonly remember?: boolean;
}

export interface WjPdfLoaded {
  readonly pageCount: number;
}

/** A page that is not drawn until now, on the screen or for a print. It may still be drawn later. */
export interface WjPdfPageFailed {
  /** From 1. */
  readonly page: number;
  readonly cause: unknown;
}

/** In CSS pixels, at 100 %, as the reader sees the page. */
export interface WjPdfPageSize {
  readonly width: number;
  readonly height: number;
}

/** What the app gives to the component. */
export interface EngineInputs {
  readonly src: WjPdfSource | null;
  readonly password: string | null;
  /** From 1. */
  readonly page: number;
  readonly zoom: WjPdfZoom;
  readonly scroll: WjPdfScroll;
  readonly spread: WjPdfSpread;
  readonly rotation: WjPdfRotation;
  /** Whether Ctrl and the wheel, or the pinch of a touchpad, zoom the document. */
  readonly wheelZoom: boolean;
  /** Whether the addresses written in the text are links. */
  readonly textLinks: boolean;
  readonly pointerTool: WjPdfPointerTool;
  /** `null` for the colours of the file. */
  readonly pageColors: WjPdfPageColors | null;
  /** The name of a link to a page, from 1, when the file gives none. */
  readonly linkToPage: (page: number) => string;
  /** The name of a layer of notes that has none. */
  readonly noteLayer: () => string;
  /** The name of a kind of note, for screen readers. */
  readonly noteKind: (kind: WjPdfNote['kind']) => string;
  /** What the bar of a selected note says. */
  readonly noteTexts: () => NoteTexts;
  /** What the app chose for its prints, from what counts more. */
  readonly printOptions: () => readonly (WjPdfPrintOptions | null | undefined)[];
}

/** What the component gives back to the app. */
export interface EngineEvents {
  /** From 1. */
  pageChanged(page: number): void;
  /** The reader used Ctrl and the wheel, or the pinch of a touchpad. */
  zoomChanged(zoom: number): void;
  loaded(event: WjPdfLoaded): void;
  failed(error: WjPdfError): void;
  passwordRequired(request: WjPdfPasswordRequest): void;
  pageFailed(event: WjPdfPageFailed): void;
  printed(event: WjPdfPrinted): void;
}

/** A page to put in the DOM. Lengths are CSS pixels, from the top of the content. */
export interface MountedPage {
  /** From 0. */
  readonly index: number;
  /** For CSS. In a row it is where the page stays while the others, that are higher, are scrolled. */
  readonly top: string;
  /**
   * For CSS. `null` when the style sheet puts it in the middle, as each page that is always alone, and in a
   * row: there it would stay at that side of the window.
   */
  readonly left: string | null;
  /** For CSS: where a page of a row begins. `null` in the other layouts. */
  readonly margin: string | null;
  /** Of the band before or after the only one that is seen: it is there to be ready, and is hidden. */
  readonly isBeside: boolean;
  readonly width: number;
  readonly height: number;
}

/** How long the search waits for the drawings before each page that it reads, in milliseconds. */
const DRAWING_WAIT = 500;

/** Of the automatic zoom: on a large window, the letters of a page as wide as that are too large. */
const MAX_AUTO_ZOOM = 1.25;

const NO_SIZES: readonly Size[] = [];
const NO_LATE_SIZES: ReadonlyMap<number, Size> = new Map();
const NONE_FAILED: ReadonlySet<number> = new Set();

function positionOf({ scrollTop, scrollLeft }: HTMLElement): ScrollPosition {
  return { top: scrollTop, left: scrollLeft };
}

/** In the middle of the window, or as far down as its end goes when it is higher. */
function stayIn({ gap }: Layout, height: number): string {
  return `min(50% - ${height / 2}px, 100% - ${height + gap}px)`;
}

/** The band is in the middle of the window, or begins at its left edge when it is wider. */
function leftIn(layout: Layout, index: number): string | null {
  const half = bandWidth(layout, bandOf(layout, index)) / 2;
  return layout.between === null
    ? null
    : `calc(max(0px, 50% - ${half}px) + ${pageLeft(layout, index)}px)`;
}

function isSamePlace(a: WjPdfPlace | null, b: WjPdfPlace | null): boolean {
  return a?.page === b?.page && a?.position === b?.position;
}

function isSameRange(a: PageRange, b: PageRange): boolean {
  return a.first === b.first && a.end === b.end;
}

function isIn({ first, end }: PageRange, index: number): boolean {
  return index >= first && index < end;
}

/**
 * One viewer, without a framework (D2). What a component does with it:
 * - in the scroller it puts one element as high as `contentHeight`, with `effectiveZoom` in
 *   `--wj-pdf-zoom` and the class `wj-pdf-turned-` with `rotation`, and in that one host for each of
 *   `pages`, by `index`;
 * - it calls `attach` when the scroller is in the DOM, and what that returned when it goes away;
 * - it calls `update` with all the inputs when one of them changes;
 * - it calls `paint` when a host is created, and what that returned when the host goes away;
 * - it calls `keepPlace` after each render in which `contentHeight` or `pages` changed, before the
 *   browser paints.
 */
export class Engine {
  private readonly loader: Loader;
  private readonly chosenZoom = signal<WjPdfZoom>(1);
  private readonly chosenScroll = signal<WjPdfScroll>('vertical');
  /** The two in use: the presentation has its own, and leaves those of the reader as they are. */
  private readonly zoom = computed(() => (this.presentation.on() ? 'page-fit' : this.chosenZoom()));
  private readonly scroll = computed(() => (this.presentation.on() ? 'page' : this.chosenScroll()));
  /** The inside of the scroller. The width stays when the viewer is hidden, the height is then 0. */
  private readonly windowWidth = signal(0);
  private readonly windowHeight = signal(0);
  private readonly areAddressesLinks = signal(false);
  /** Not in a viewer that is hidden: the letters have no place there. */
  private readonly textLinks = computed(
    () => this.areAddressesLinks() && this.windowHeight() > 0 && this.scale() > 0,
  );
  /** With the horizontal scrollbar, which must not change the zoom that makes it come and go. */
  private readonly fullHeight = signal(0);
  /** Without that scrollbar. As the other one, it stays when the viewer is hidden. */
  private readonly innerHeight = signal(0);
  private readonly turn = signal<WjPdfRotation>(0);
  private readonly spread = signal<WjPdfSpread>('none');
  /** The spread in use. */
  private readonly pairs = computed(() => (hasSpreads(this.scroll()) ? this.spread() : 'none'));
  private readonly pageColors = signal<PageColors | null>(null);
  /** The sizes that differ from that of page 1, known when each page arrives. */
  private readonly lateSizes = signal(NO_LATE_SIZES);
  private readonly drawScale = signal<DrawScale | null>(null);
  private readonly exchange = new PageExchange();
  /** The pages that the selection of the reader keeps in the DOM, wherever the window is. */
  private readonly selected = signal(NO_PAGES);
  private readonly failedPages = signal(NONE_FAILED);
  /** The hosts of the component, and their pages. */
  private readonly hosts = new Map<HTMLElement, number>();
  /** The pages of the document that have arrived, by their index. */
  private readonly arrivedPages = new Map<number, PDFPageProxy>();
  private readonly fileDownload = new Download();
  private readonly attachments = new Attachments();
  private readonly wholeCopy: WholeCopy;

  /** The last ones received, also while not attached. */
  private inputs: EngineInputs | null = null;
  /** The ones in use, since `attach`. */
  private applied: EngineInputs | null = null;
  /** The last `goTo` received while not attached, or before the first inputs. */
  private waitingGoTo: (() => void) | null = null;
  private scroller: HTMLElement | null = null;
  private focus: FocusKeeper | null = null;
  private closeDocument: () => void = () => undefined;
  /** Where the presentation goes back to, with the side at a zoom of 1. `null` when that was in another document. */
  private before: { readonly place: Anchor; readonly left: number } | null = null;

  private readonly ready: Signal<ReadyState | null> = computed(() => {
    const state = this.loader.state();
    return state.status === 'ready' ? state : null;
  });
  private readonly document: Signal<PDFDocumentProxy | null> = computed(
    () => this.ready()?.document ?? null,
  );

  /** The pages, from 0, that are an empty paper, and that nothing will fill. */
  readonly pagesNotShown: Signal<ReadonlySet<number>> = this.failedPages;

  readonly status: Signal<WjPdfStatus> = computed(() => this.loader.state().status);
  readonly error: Signal<WjPdfError | null> = computed(() => {
    const state = this.loader.state();
    return state.status === 'failed' ? state.error : null;
  });
  readonly pageCount: Signal<number> = computed(() => this.document()?.numPages ?? 0);
  /** How much of the file has arrived, from 0 to 1, or `null` when it is unknown. */
  readonly progress: Signal<number | null>;

  /** The file is on its way to the reader, who asked to download it. */
  readonly downloading: Signal<boolean> = this.fileDownload.isRunning;

  private readonly presentation = new Presentation({
    isReady: () => untracked(this.status) === 'ready',
    asked: () => {
      const left = (this.scroller?.scrollLeft ?? 0) / untracked(this.effectiveZoom);
      this.before = { place: this.from(), left };
    },
    ended: () => this.endPresentation(),
    takeFocus: () => this.focus?.take(),
  });
  readonly presenting: Signal<boolean> = this.presentation.on;
  readonly canPresent: Signal<boolean> = this.presentation.isPossible;

  private readonly filePrint: Print;
  readonly printing: Signal<WjPdfPrintProgress | null>;

  private readonly focusWithin = new FocusWithin();
  readonly focused: Signal<boolean> = this.focusWithin.focused;

  /** What the app gave, and 0 for what is not a rotation. */
  readonly rotation: Signal<WjPdfRotation> = this.turn;

  /** As the file gives them. */
  private readonly fileSizes: Signal<readonly Size[]> = computed(() => {
    const state = this.loader.state();
    if (state.status !== 'ready') {
      return NO_SIZES;
    }
    const late = this.lateSizes();
    return Array.from(
      { length: state.document.numPages },
      (_, index) => late.get(index) ?? state.firstPage,
    );
  });

  /** As the reader sees them. */
  private readonly sizes: Signal<readonly Size[]> = computed(() => {
    const rotation = this.turn();
    return this.fileSizes().map((size) => turned(size, rotation));
  });

  /** The zoom in use, where 1 is 100 %. */
  readonly effectiveZoom: Signal<number> = computed(() => {
    const zoom = this.zoom();
    if (zoom !== 'page-width' && zoom !== 'page-fit' && zoom !== 'auto') {
      // An app without types can give a text.
      const scale = Number(zoom);
      return Number.isNaN(scale) ? 1 : clampScale(scale);
    }
    const sizes = this.sizes();
    const width = this.windowWidth();
    if (!sizes.length || width <= 0) {
      return 1;
    }
    if (zoom !== 'page-fit') {
      const across = hasPairs(sizes.length, this.pairs()) ? 2 : 1;
      const [{ width: pageWidth, height }] = sizes;
      const scale = pageWidthScale(width, { width: across * pageWidth, height });
      return zoom === 'auto' ? Math.min(scale, MAX_AUTO_ZOOM) : scale;
    }
    // In a row the scrollbar is always there.
    const height = this.scroll() === 'horizontal' ? this.innerHeight() : this.fullHeight();
    // Not `place.page`, which needs the layout, which needs this zoom. In the wrapped scroll the zoom
    // decides the bands: with that of the current page, they would change while the reader scrolls.
    const index = this.scroll() === 'wrapped' ? 0 : Math.min(this.place.index(), sizes.length - 1);
    const size = spreadSize(sizes, index, this.pairs());
    if (height <= 0) {
      return 1;
    }
    if (this.presentation.on()) {
      return wholeScale({ width, height }, size);
    }
    // One pixel less for a page that has to be all there: no rounding makes a scrollbar.
    const room = this.scroll() === 'page' || this.scroll() === 'horizontal' ? height - 1 : height;
    return pageFitScale({ width, height: room }, size);
  });

  /** The only band that is seen, or `null`. A number: the pages of a band have the same layout. */
  private readonly only = computed(() => {
    const last = this.sizes().length - 1;
    return this.scroll() === 'page' && last >= 0
      ? spreadBand(Math.min(this.place.index(), last), this.pairs())
      : null;
  });

  private readonly layout: Signal<Layout> = computed(() => {
    const [sizes, zoom, pairs] = [this.sizes(), this.effectiveZoom(), this.pairs()];
    if (this.scroll() === 'wrapped') {
      return bandLayout(sizes, zoom, wrappedBands(sizes, zoom, this.windowWidth()), GAP);
    }
    if (this.scroll() === 'horizontal') {
      return rowLayout(sizes, zoom);
    }
    const only = this.only();
    if (only !== null) {
      const gap = this.presentation.on() ? 0 : GAP;
      return bandLayout(sizes, zoom, spreadBands(sizes.length, pairs), 0, only, gap);
    }
    // The pages of a spread touch: a picture on both is whole.
    return pairs === 'none'
      ? columnLayout(sizes, zoom)
      : bandLayout(sizes, zoom, spreadBands(sizes.length, pairs), 0);
  });
  /** Whether all the pages are in a row, that the reader scrolls to the side. */
  readonly isRow: Signal<boolean> = computed(() => this.layout().isRow);
  /** Whether the style sheet does not put each page in the middle: some are side by side, or only one band is seen. */
  readonly isSideBySide: Signal<boolean> = computed(
    () => this.isRow() || this.layout().between !== null,
  );
  /** Whether the reader sees one band at a time, that they turn. */
  readonly isOneBand: Signal<boolean> = computed(() => this.layout().only !== null);
  /** The pages of the only band that is seen, or `null` when the bands follow each other. */
  private readonly band = computed(
    () => {
      const { only, firsts } = this.layout();
      return only === null ? NO_PAGES : { first: firsts[only], end: firsts[only + 1] };
    },
    { equal: isSameRange },
  );
  private readonly pagesTurned = signal(NO_PAGES);
  /**
   * The pages that the reader sees since they turned the last one, one band at a time. None when they
   * have turned nothing, or when the bands follow each other.
   */
  readonly turned: Signal<PageRange> = this.pagesTurned;
  private readonly place: Place = new Place(this.layout, this.windowHeight, this.windowWidth);
  /** Where the reader is. `null` without a document: the start of a file on its way is no place. */
  readonly readerPlace: Signal<WjPdfPlace | null> = computed(
    () => this.document() && { page: this.place.page(), position: this.place.position() },
    { equal: isSamePlace },
  );
  private readonly places = new Places(this.place, () => untracked(this.search.asked));
  /** Whether `back` has something to do. */
  readonly canGoBack: Signal<boolean> = this.places.canGoBack;
  /** Who is brought somewhere by a link or by the search. */
  private readonly follower = new Follower(this.place);
  private readonly side = new SideScroll(this.place, this.hosts);
  private readonly marks = new HitMarks();
  /** The window along the way of the bands, 0 when the viewer is hidden. */
  private readonly windowLength = computed(() =>
    this.isRow() && this.windowHeight() > 0 ? this.windowWidth() : this.windowHeight(),
  );
  private readonly seen = computed(() =>
    pagesInWindow(this.layout(), this.place.edge(), this.windowLength()),
  );
  private readonly queue = new RenderQueue(
    () => untracked(this.place.page) - 1,
    () => untracked(this.seen),
  );

  /** The first page of the band after the current one, and of the one before, from 1. */
  private readonly next = computed(() => this.beside(1));
  private readonly previous = computed(() => this.beside(-1));
  readonly hasNext: Signal<boolean> = computed(() => this.next() !== null);
  readonly hasPrevious: Signal<boolean> = computed(() => this.previous() !== null);

  private readonly range = computed(
    () => mountedPages(this.layout(), this.place.edge(), this.windowLength()),
    { equal: isSameRange },
  );

  readonly contentHeight: Signal<number> = computed(() => contentSize(this.layout()).height);
  /** `null` when it is as wide as the window. */
  readonly contentWidth: Signal<number | null> = computed(() => contentSize(this.layout()).width);

  /**
   * Those near the window and the selected ones, so there may be a hole.
   *
   * A new array for each layout, also when its content is the same: `keepPlace` is called only after
   * a render. So it reads `layout` in any case, and must never get an `equal`.
   */
  readonly pages: Signal<readonly MountedPage[]> = computed(() => {
    const layout = this.layout();
    const sizes = this.sizes();
    const zoom = this.effectiveZoom();
    const near = this.range();
    const kept = this.selected();
    const pages: MountedPage[] = [];
    const last = Math.min(Math.max(near.end, kept.end), sizes.length);
    for (let index = Math.min(near.first, kept.first); index < last; index++) {
      if (isIn(near, index) || isIn(kept, index)) {
        const size = { width: sizes[index].width * zoom, height: sizes[index].height * zoom };
        pages.push({ index, ...this.spotOf(layout, index, size), ...size });
      }
    }
    return pages;
  });

  private spotOf(
    layout: Layout,
    index: number,
    { width, height }: Size,
  ): Pick<MountedPage, 'isBeside' | 'top' | 'left' | 'margin'> {
    const start = pageStart(layout, index);
    if (layout.isRow) {
      const margin = `${layout.gap}px 0 0 ${start}px`;
      return { isBeside: false, top: stayIn(layout, height), left: null, margin };
    }
    if (layout.only !== null && bandOf(layout, index) !== layout.only) {
      // Up and on the left, a page does not make the content larger.
      return { isBeside: true, top: `${-height}px`, left: `${-width}px`, margin: null };
    }
    return { isBeside: false, top: `${start}px`, left: leftIn(layout, index), margin: null };
  }

  /** The search in the whole document, which the app drives. */
  readonly search: Search;
  /** The table of contents of the document, which the app reads and drives. */
  readonly outline: Outline;
  /** What the file says beside its pages. */
  readonly details: FileDetails;
  /** The layers of the file. Those of the notes are in `notes`. */
  readonly layers: FileLayers;
  /** The notes of the app and of the reader. */
  readonly notes: Notes;
  private readonly shownNotes = computed(() =>
    notesByPage(this.notes.layers(), this.notes.notes()),
  );
  /** Those that are drawn, for each page, from 1. */
  private readonly noteViews = new Map<number, NotesView>();
  private readonly noteFocus = new NoteFocus(
    this.noteViews,
    () => this.notes.selected(),
    () => this.scroller,
  );
  /** Who wants to know that the notes of a page, from 1, are drawn. */
  private readonly notesDrawn = new Set<(page: number) => void>();
  /** Who wants to know that a page, from 1, is about to leave the DOM. */
  private readonly pagesLeft = new Set<(page: number) => void>();
  private readonly notesPart: NotesPart = new Part(
    () => import('./notes-view'),
    (cause) => this.config.warn?.(`The notes cannot be shown: ${String(cause)}`),
  );
  private readonly thumbnails: Thumbnails;

  /** The copy of the whole document, for the reader who does not see it. `null` when there is none. */
  readonly copy: Signal<CopyState | null>;

  private readonly scale = computed(() => this.drawScale()?.value() ?? 0);
  /** The zoom to draw for, or 0 for a viewer that was never seen. */
  private readonly zoomToDraw = computed(() => (this.windowWidth() > 0 ? this.effectiveZoom() : 0));

  private readonly isHand = signal(false);
  /**
   * The document, while the hand can move it: a tool of the notes comes first, and in the presentation
   * there is nothing to move.
   */
  private readonly inHand = computed(() =>
    this.isHand() && !isTool(this.notes.tool()) && !this.presentation.on() ? this.document() : null,
  );

  /** Starts nothing: a component may be created and thrown away without a word. */
  constructor(
    private readonly config: LoaderConfig,
    private readonly watch: Watch,
    private readonly events: EngineEvents,
  ) {
    this.loader = new Loader(config);
    this.progress = this.loader.progress;
    this.search = new Search({
      document: this.document,
      place: this.place,
      leave: () => this.leave(),
      show: (hit, shown) => this.showHit(hit, shown),
      drawn: () => this.queue.rest(DRAWING_WAIT),
      warn: config.warn,
    });
    this.details = new FileDetails({ file: this.ready, warn: config.warn });
    this.layers = new FileLayers({ document: this.document, warn: config.warn });
    this.outline = new Outline({
      document: this.document,
      place: this.place,
      leave: () => this.leave(),
      follow: (document, target, arrived) => this.followLink(document, target, arrived),
      warn: config.warn,
    });
    this.notes = new Notes({
      document: this.document,
      layerName: () => this.inputs?.noteLayer() ?? '',
      show: (note, isFocused) => this.showNote(note, isFocused),
      placeAt: (x, y) => this.placeAt(x, y),
      picture: (file, width) => this.newPicture(file, width),
      write: (notes) => this.withNotes(notes),
    });
    this.wholeCopy = new WholeCopy({
      document: () => untracked(this.document),
      drawn: () => this.queue.rest(DRAWING_WAIT),
      missing: (count) => this.warnOfCopy(count),
    });
    this.copy = this.wholeCopy.state;
    this.thumbnails = new Thumbnails({
      document: () => untracked(this.document),
      rotation: () => untracked(this.turn),
      layers: () => untracked(this.layers.look),
      colors: () => untracked(this.pageColors),
      queue: this.queue,
      isRead: (index) => this.isRead(index),
      sized: (index, size) => this.keepSize(index, size),
      warn: config.warn,
    });
    this.filePrint = new Print({
      queue: this.queue,
      printed: (event) => this.events.printed(event),
      failed: (page, cause) => this.pageFailed(page, cause),
      warn: config.warn,
    });
    this.printing = this.filePrint.printing;
  }

  /**
   * Starts everything, in a scroller that is in the DOM. The viewer is what goes on the whole screen, with
   * the scroller in it. Returns what stops everything.
   */
  attach(scroller: HTMLElement, viewer: HTMLElement = scroller): () => void {
    return untracked(() => {
      const drawScale = new DrawScale();
      const focus = new FocusKeeper(scroller, this.hosts);
      this.scroller = scroller;
      this.focus = focus;
      // The browser scrolls it with the keys only when it can have the focus.
      scroller.tabIndex = 0;
      batch(() => {
        this.measure();
        this.drawScale.set(drawScale);
        this.apply();
      });
      const stops = [
        this.presentation.attach(viewer),
        this.followWindow(scroller),
        this.followWheel(scroller),
        this.followSelection(scroller),
        followTab(scroller, this.hosts, this.isRow),
        this.focusWithin.follow(scroller),
        followNotes(scroller, { views: this.noteViews, notes: this.notes }),
        this.followTools(scroller),
        followHand(scroller, this.inHand, this.watch),
        this.followTurns(scroller, viewer),
        keepTab(viewer, scroller, () => untracked(this.presenting)),
        ...this.startWatches(scroller, drawScale),
      ];
      let isAttached = true;
      return () => {
        if (isAttached) {
          isAttached = false;
          stops.forEach((stop) => stop());
          drawScale.destroy();
          focus.destroy();
          this.focus = null;
          this.forget();
        }
      };
    });
  }

  /** The inputs of the component: all of them, when one changes. */
  update(inputs: EngineInputs): void {
    this.inputs = { ...inputs, src: copyOf(inputs.src) };
    if (this.scroller) {
      untracked(() => batch(() => this.apply()));
    }
  }

  /** Draws a page, from 0, in its host, for each document. Returns what stops it. */
  paint(index: number, host: HTMLElement): () => void {
    let unmount: () => void = () => undefined;
    const leave = () => {
      this.pagesLeft.forEach((told) => told(index + 1));
      unmount();
    };
    this.hosts.set(host, index);
    const stopWatch = this.watch(this.ready, (ready) => {
      leave();
      unmount =
        ready && index < ready.document.numPages ? this.mount(ready, index, host) : () => undefined;
    });
    return () => {
      stopWatch();
      leave();
      this.hosts.delete(host);
    };
  }

  /** The size of a page, from 1, that of page 1 until it is known. `null` when there is no such page. */
  pageSize(page: number): WjPdfPageSize | null {
    return this.sizes()[page - 1] ?? null;
  }

  /** Selects the whole document, and nothing of the app. Without one it does nothing. */
  selectAll(): void {
    if (this.scroller && untracked(this.document)) {
      selectAll(this.scroller);
    }
  }

  /** Keeps a small drawing of a page, from 1, in an element of the app. Returns what takes it away. */
  drawThumbnail(page: number, host: HTMLElement): () => void {
    return this.thumbnails.add(page - 1, host);
  }

  /** The newest `contentHeight` and `pages` are in the DOM. */
  keepPlace(): void {
    untracked(() => {
      if (this.scroller) {
        // Only the height: a new width would make a layout that is not in the DOM.
        this.windowHeight.set(this.scroller.clientHeight);
        this.restore(this.scroller);
        this.side.apply(this.scroller, this.layout());
        this.focus?.check();
        if (this.layout().only !== null) {
          // The page of the note was there already, but hidden.
          this.noteFocus.check();
        }
      }
    });
  }

  /** Goes to a page, from 1, and to a part of its height, from 0 to 1. */
  goTo(page: number, position = 0, options?: WjPdfGoToOptions): void {
    if (!this.scroller || !this.inputs) {
      // There is no document to go back in.
      this.waitingGoTo = () => this.go(page, position);
      return;
    }
    untracked(() => {
      if (options?.remember && this.document()) {
        const from = this.from();
        this.go(page, position);
        this.places.jumped(from);
      } else {
        this.go(page, position);
      }
    });
  }

  /** Goes to the first page of the next band. Returns whether there was one. */
  goToNext(): boolean {
    return this.turnTo(untracked(this.next));
  }

  goToPrevious(): boolean {
    return this.turnTo(untracked(this.previous));
  }

  /**
   * Goes back to where the last jump began, or stops the one that is on its way. Returns whether there
   * was something to do.
   */
  back(): boolean {
    return untracked(() =>
      batch(() => {
        const to = this.places.take();
        if (!to) {
          return false;
        }
        // It is on the page that goes away, or it is out of the pages and stays there.
        const isFocusInPage = !!this.focus?.isInPage();
        this.forgetMoves();
        if (to !== 'here') {
          this.place.returnTo(to);
          this.settle();
          this.showSide(to.index);
          if (isFocusInPage) {
            this.focus?.give(this.place.page() - 1);
          }
        }
        return true;
      }),
    );
  }

  /** Shows the pages on the whole screen, one at a time. Resolves to whether it does. */
  present(): Promise<boolean> {
    return this.presentation.start();
  }

  /** Ends the presentation, and goes back to where it began. */
  stopPresenting(): void {
    this.presentation.stop();
  }

  /**
   * The bytes of the file, as it was opened, when all of it is here. `null` without a document, or
   * when it is closed meanwhile.
   */
  async getData(): Promise<Uint8Array | null> {
    const file = untracked(this.ready);
    return file && dataOf(file);
  }

  /** Gives the file to the reader, as it is or with the notes. Resolves to whether it did. */
  async download(
    fileName?: string | null,
    { notes = false }: { readonly notes?: boolean } = {},
  ): Promise<boolean> {
    const file = untracked(this.ready);
    const name = fileName || fileNameOf(this.applied?.src ?? null);
    // Without any, it is the same download as that of the file alone.
    const write = notes && this.notes.hasShown() ? () => this.notes.toPdf() : undefined;
    return !!file && this.fileDownload.start(file, name, write);
  }

  /** The bytes of an attachment. `null` without a document, and when it does not have it. */
  async getAttachment(id: string): Promise<Uint8Array | null> {
    const file = untracked(this.ready);
    return file && this.attachments.read(file, id);
  }

  /** Gives an attachment to the reader. Resolves to whether it did. */
  async downloadAttachment(id: string, fileName?: string): Promise<boolean> {
    const file = untracked(this.ready);
    try {
      return !!file && (await this.attachments.download(file, id, fileName || undefined));
    } catch (error) {
      const { kind, cause = error } = error as Partial<WjPdfError>;
      if (kind !== 'password') {
        // The list of the attachments only says that it failed.
        this.config.warn?.(`An attachment cannot be given: ${String(withoutSecrets(cause))}`);
      }
      throw error;
    }
  }

  pagesToPrint(options?: WjPdfPrintOptions): readonly number[] {
    return pagesToPrint(this.pageCount(), this.printChoices(options));
  }

  async print(options?: WjPdfPrintOptions): Promise<boolean> {
    return untracked(() => {
      const file = this.ready();
      const choices = this.printChoices(options);
      const request = {
        pages: pagesToPrint(this.pageCount(), choices),
        resolution: printResolution(choices),
        notes: printsNotes(choices) ? [...this.shownNotes().values()].flat() : [],
        layers: this.layers.looked(),
      };
      return !!file && this.filePrint.start(file, request);
    });
  }

  cancelPrint(): void {
    this.filePrint.cancel();
  }

  private printChoices(options?: WjPdfPrintOptions) {
    return [options, ...(this.inputs?.printOptions() ?? [])];
  }

  private async withNotes(notes: readonly WjPdfNote[]): Promise<Uint8Array | null> {
    const file = untracked(this.ready);
    if (!file || !notes.length) {
      return file && dataOf(file);
    }
    const part = await import('./notes-pdf').catch((cause: unknown) => {
      throw new WjPdfError('network', cause);
    });
    return part.writeNotes(file, notes, this.config.warn);
  }

  /** Puts in use what has changed in the inputs, in this order: the page is of the new document. */
  private apply(): void {
    const { inputs, applied } = this;
    if (!inputs) {
      return;
    }
    this.applied = inputs;
    if (!applied || !Object.is(inputs.zoom, applied.zoom)) {
      this.chosenZoom.set(inputs.zoom);
      this.side.forgetReturn();
      if (applied && inputs.zoom === 'page-fit' && this.presentation.on()) {
        // It is seen at the end, and nothing moves now.
        this.before &&= {
          place: { index: this.before.place.index, down: 0, across: 0, above: 0, beside: 0 },
          left: 0,
        };
      } else if (applied && inputs.zoom === 'page-fit') {
        // To see the whole page. What else comes with it is applied after, and wins.
        this.go(this.place.index() + 1);
      }
    }
    this.arrange(inputs);
    this.turn.set(toRotation(inputs.rotation));
    this.areAddressesLinks.set(inputs.textLinks);
    this.isHand.set(inputs.pointerTool === 'hand');
    if (!isSamePageColors(inputs.pageColors, applied?.pageColors ?? null)) {
      this.pageColors.set(readPageColors(inputs.pageColors, this.config.warn));
    }
    const oldSource = applied?.src ?? null;
    if (!isSameSource(inputs.src, oldSource)) {
      this.open(inputs);
      if (oldSource) {
        this.exchange.left();
        this.go(1);
      }
    } else if (inputs.password !== null && inputs.password !== applied?.password) {
      this.usePassword(inputs.password, inputs);
    }
    if (this.exchange.received(inputs.page)) {
      this.go(inputs.page);
    }
    this.waitingGoTo?.();
    this.waitingGoTo = null;
  }

  private arrange({ scroll, spread }: EngineInputs): void {
    const before = this.layout();
    this.chosenScroll.set(toScroll(scroll));
    this.spread.set(toSpread(spread));
    if (this.scroller && this.layout() !== before) {
      // Another page can come on its left. It is applied after the render, with the pages in their places.
      // Who leaves a row is at the left of the new pages.
      const left = before.isRow ? 0 : this.scroller.scrollLeft;
      this.side.ask(this.scroller, this.place.index(), null, left);
    }
  }

  private open({ src, password }: EngineInputs): void {
    this.close();
    if (src) {
      this.closeDocument = this.loader.load(src, password);
    }
  }

  private close(): void {
    this.forgetMoves();
    this.before = null;
    this.places.clear();
    this.wholeCopy.forget();
    this.closeDocument();
    this.closeDocument = () => undefined;
    this.arrivedPages.clear();
    this.lateSizes.set(NO_LATE_SIZES);
    this.failedPages.set(NONE_FAILED);
    // It would fall on the next document.
    this.selected.set(NO_PAGES);
    if (this.scroller) {
      dropSelection(this.scroller);
    }
  }

  /** A password that came after its document. */
  private usePassword(password: string, inputs: EngineInputs): void {
    const state = this.loader.state();
    if (state.status === 'password') {
      state.request.submit(password);
    } else if (state.status === 'loading') {
      this.open(inputs);
    }
  }

  private go(page: number, position = 0): void {
    this.forgetMoves();
    this.goToStart(page, position);
  }

  private goToStart(page: number, position = 0): void {
    this.place.goTo(page, position);
    this.settle();
    this.showSide(untracked(this.place.index));
  }

  /** Brings a page, from 0, or a part of it, into the window from the side. */
  private showSide(index: number, part: PagePart | null = null): void {
    if (this.scroller) {
      this.side.ask(this.scroller, index, part);
      // Until then the pages in the DOM are where another layout put them. `keepPlace` does it after.
      if (this.place.isRendered()) {
        this.side.apply(this.scroller, this.layout());
      }
    }
  }

  private beside(step: 1 | -1): number | null {
    const layout = this.layout();
    // Without a document the page is 1, and there are no bands.
    const band = pageCount(layout) ? bandOf(layout, this.place.page() - 1) + step : -1;
    return band >= 0 && band < bandCount(layout) ? layout.firsts[band] + 1 : null;
  }

  private turnTo(page: number | null): boolean {
    if (page === null || !this.scroller) {
      return false;
    }
    untracked(() => this.go(page));
    return true;
  }

  /** Goes to the band after or before, one band at a time: to its start, or to its end. */
  private turnBand(step: TurnStep, isToEnd = false): boolean {
    return untracked(() => {
      const page = step > 0 ? this.next() : this.previous();
      if (page === null) {
        return false;
      }
      this.forgetMoves();
      this.place.goTo(page);
      if (isToEnd) {
        this.place.scrollTo(Infinity, page - 1);
      }
      this.settle();
      this.showSide(page - 1);
      return true;
    });
  }

  /** The reader goes somewhere else: what is on its way must not bring them back. */
  private forgetMoves(): void {
    this.follower.forget();
    this.search.forgetMove();
    this.outline.forgetMove();
    this.places.forget();
    this.side.forget();
    this.focus?.forget();
    this.noteFocus.forget();
  }

  private endPresentation(): void {
    const { before, scroller } = this;
    this.before = null;
    if (before && scroller) {
      this.forgetMoves();
      this.place.returnTo(before.place);
      this.settle();
      this.side.returnTo(scroller, before.left);
    }
  }

  /** A jump begins, instead of what is on its way. Returns what ends its wait. */
  private leave(): () => void {
    this.forgetMoves();
    return this.places.expect();
  }

  /** Where the reader is now, also when they have scrolled and the event is still on its way. */
  private from(): Anchor {
    this.settle();
    return this.place.mark();
  }

  private followLink(document: PDFDocumentProxy, target: Target, arrived?: () => void): void {
    this.leave();
    // Only the page tells where the numbers of the file are.
    this.follower.follow(document.getPage(target.index + 1), (page) =>
      untracked(() =>
        batch(() => {
          const from = this.from();
          this.goToTarget(target, page);
          this.places.jumped(from);
          arrived?.();
        }),
      ),
    );
  }

  /** Reads the page of the hit again: it may never have been in the DOM. Returns what stops it. */
  private showHit(hit: WjPdfHit, shown: () => void): () => void {
    const document = untracked(this.document);
    if (!document) {
      return () => undefined;
    }
    const { signal: never } = new AbortController();
    const end = this.places.expect();
    const stop = this.follower.follow(readPage(document, hit.page - 1, never), (read) =>
      untracked(() =>
        batch(() => {
          end();
          const from = this.from();
          this.goToHit(hit, read);
          this.places.found(from);
          shown();
        }),
      ),
    );
    return () => {
      stop();
      end();
    };
  }

  private goToHit(hit: WjPdfHit, read: ReadPage | null): void {
    this.goToPlace(
      hit.page - 1,
      read?.page ?? null,
      (viewport) => read && placeOf(read, hit, viewport),
    );
  }

  private showNote(note: WjPdfNote, isFocused: boolean): void {
    this.forgetMoves();
    if (isFocused) {
      this.noteFocus.give(note);
    }
    const coming = this.document()?.getPage(note.page);
    if (coming) {
      this.follower.follow(coming, (page) =>
        untracked(() =>
          batch(() =>
            this.goToPlace(note.page - 1, page, (viewport) => partOfNote(note, viewport)),
          ),
        ),
      );
    }
  }

  /**
   * Brings a part of a page, from 0, to the middle of the window, if it is not near it already. Without
   * the page, or the part, to the start of the page.
   */
  private goToPlace(
    index: number,
    page: PDFPageProxy | null,
    partIn: (viewport: PageViewport) => PagePart | null,
  ): void {
    if (page) {
      this.keepSize(index, pageSize(page));
    }
    const part = page && partIn(pageViewport(page, 1, this.turn()));
    this.side.forget();
    // In the wrapped scroll it is page 1 that fits, and this one can be larger.
    if (!part || (this.zoom() === 'page-fit' && this.scroll() !== 'wrapped')) {
      this.goToStart(index + 1);
      return;
    }
    this.goToPart(index, part);
    this.showSide(index, part);
  }

  /** The place under a point of the window, where the reader sees a page that has arrived. */
  private placeAt(x: number, y: number): WjPdfNotePlace | null {
    const point = { x, y };
    if (!this.scroller || !isInside(windowOf(this.scroller), point)) {
      return null;
    }
    // A click there is for the note that is selected, and not for the page under it.
    if (
      isOnNoteBar((this.scroller.getRootNode() as Document | ShadowRoot).elementFromPoint(x, y))
    ) {
      return null;
    }
    for (const [host, index] of this.hosts) {
      const box = host.getBoundingClientRect();
      if (isInside(box, point)) {
        const page = this.arrivedPages.get(index);
        return page ? placeIn(page, this.turn(), box, point) : null;
      }
    }
    return null;
  }

  /** What a note of the picture in this file has, in the middle of what the reader sees. */
  private async newPicture(file: Blob, width?: number): Promise<NewPicture | null> {
    const part = await import('./new-picture').catch((cause: unknown) => {
      this.config.warn?.(`The picture cannot be added: ${String(cause)}`);
    });
    return part ? part.newPicture(file, () => this.view(), width) : null;
  }

  private view(): View | null {
    const pages = Array.from(this.hosts, ([host, index]) => ({
      page: this.arrivedPages.get(index),
      box: host.getBoundingClientRect(),
    }));
    return (
      this.scroller && {
        window: windowOf(this.scroller),
        turn: this.turn(),
        pages: pages.filter((one): one is View['pages'][number] => !!one.page),
      }
    );
  }

  private goToPart(index: number, part: PagePart): void {
    const { only, firsts, isRow } = this.layout();
    if (isRow) {
      this.place.bring(index, part, this.innerHeight());
      this.settle();
      return;
    }
    if (only !== null && !isIn({ first: firsts[only], end: firsts[only + 1] }, index)) {
      // The other bands have no line of their own to go to.
      this.place.goTo(index + 1);
    }
    const layout = this.layout();
    // Of a hidden window, the last height.
    const height = this.windowHeight() || this.fullHeight();
    const line =
      pageStart(layout, index) + ((part.top + part.bottom) / 2) * pageHeight(layout, index);
    const inWindow = (line - this.place.edge()) / height;
    const isNear = inWindow > 0.25 && inWindow < 0.75;
    // Also without a move: the current page may be the one beside.
    this.place.scrollTo(isNear ? this.place.edge() : line - height / 2, index);
    this.settle();
  }

  private isOnNote(x: number, y: number): boolean {
    const place = this.placeAt(x, y);
    return !!place && !!this.noteViews.get(place.page)?.noteAt(place.x, place.y);
  }

  /** Goes where a link says, or to the start of its page when that is not known. */
  private goToTarget(target: Target, page: PDFPageProxy | null): void {
    const { index } = target;
    const rotation = this.turn();
    if (page) {
      this.keepSize(index, pageSize(page));
    }
    let position = (page && positionIn(page, target, rotation)) ?? 0;
    if (isUpwards(rotation)) {
      // What there is to read is above the target, which goes near the lower edge of the window. The
      // zoom of the page fit is known only on its page, and the height of a hidden window is the last.
      this.place.goTo(index + 1);
      const height = this.windowHeight() || this.fullHeight();
      const seen = Math.max(0, height - 2 * this.layout().gap);
      position -= seen / pageHeight(this.layout(), index);
    }
    this.go(index + 1, position);
  }

  /**
   * Sets the scroll position, if the DOM has the newest layout: there may be no render to wait for.
   * If not, a render is on its way, and until then the content may be too short.
   */
  private settle(): void {
    if (this.scroller && this.place.isRendered()) {
      this.restore(this.scroller);
    }
  }

  private restore(scroller: HTMLElement): void {
    const at = positionOf(scroller);
    const { top, left } = this.place.restore(at);
    if (top !== at.top || left !== at.left) {
      // Not an animation, whatever the styles of the app say: its steps would look like the reader.
      scroller.scrollTo({ top, left, behavior: 'instant' });
    }
  }

  private measure(): void {
    if (this.scroller) {
      const { clientWidth, clientHeight, offsetHeight } = this.scroller;
      this.windowHeight.set(clientHeight);
      if (offsetHeight > 0) {
        this.fullHeight.set(offsetHeight);
        this.innerHeight.set(clientHeight);
      }
      if (clientWidth > 0) {
        this.windowWidth.set(clientWidth);
      }
    }
  }

  private followWindow(scroller: HTMLElement): () => void {
    const scrolled = () =>
      batch(() => {
        // In a frame, the scroll events come before the observer is called.
        this.measure();
        this.place.scrolled(positionOf(scroller));
      });
    const observer = new ResizeObserver(() =>
      batch(() => {
        this.measure();
        this.settle();
        if (this.place.isRendered()) {
          this.side.apply(scroller, untracked(this.layout));
        }
      }),
    );
    scroller.addEventListener('scroll', scrolled, { passive: true });
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', scrolled);
      observer.disconnect();
    };
  }

  /**
   * Ctrl and the wheel, which is also the pinch of a touchpad, zoom the document and not the app,
   * unless the app has turned it off. In the presentation they zoom nothing. The wheel alone moves a row
   * that has nothing above or below the window.
   */
  private followWheel(scroller: HTMLElement): () => void {
    const turned = (event: WheelEvent) => {
      const isZoom = event.ctrlKey && event.cancelable;
      if (isZoom && this.presentation.on()) {
        event.preventDefault();
        return;
      }
      if (!isZoom && this.isRow()) {
        wheelAcross(scroller, event);
        return;
      }
      if (!isZoom || !this.inputs?.wheelZoom || this.status() !== 'ready') {
        return;
      }
      // Also at the limit, where the browser would go on with the whole app.
      event.preventDefault();
      const before = this.effectiveZoom();
      const zoom = wheelZoom(before, event);
      if (zoom !== before) {
        this.side.forgetReturn();
        this.chosenZoom.set(zoom);
        this.events.zoomChanged(zoom);
      }
    };
    scroller.addEventListener('wheel', turned, { passive: false });
    return () => scroller.removeEventListener('wheel', turned);
  }

  private followSelection(scroller: HTMLElement): () => void {
    return followSelection(scroller, {
      hosts: this.hosts,
      pageCount: () => untracked(this.pageCount),
      changed: (pages) => {
        // Compared here: a drag inside a page must not make a layout.
        if (!isSameRange(pages, untracked(this.selected))) {
          this.selected.set(pages);
        }
      },
      missing: (count) => this.warnOfCopy(count),
      // The hand is for the mouse and the pen: a finger selects as before.
      canDrag: ({ pointerType }) => pointerType === 'touch' || !untracked(this.inHand),
      allCopied: (first) => this.wholeCopy.start(first),
    });
  }

  private followTurns(scroller: HTMLElement, viewer: HTMLElement): () => void {
    const isWhole = computed(() => {
      const layout = this.layout();
      const isNarrow = layout.only !== null && bandWidth(layout, layout.only) <= this.windowWidth();
      return isNarrow || this.presentation.on();
    });
    return followTurns(
      scroller,
      {
        viewer,
        hosts: this.hosts,
        isOn: this.isOneBand,
        isWhole,
        isAtEdge: (step) => {
          // The event of the last scroll may be on its way.
          this.settle();
          // Then nothing scrolls, also when the page is too large for the smallest zoom.
          return untracked(this.presenting) || this.place.isAtEdge(step);
        },
        turn: (step, isToEnd) => this.turnBand(step, isToEnd),
        goToEdge: (step) => this.go(step < 0 ? 1 : untracked(this.pageCount)),
        hasTool: () => isTool(untracked(this.notes.tool)),
        isPresenting: this.presentation.on,
        isOnNote: (x, y) => this.isOnNote(x, y),
      },
      this.watch,
    );
  }

  /** The reader sees only the pages of a band. A selection in another one has no place there (D10). */
  private selectOnlyIn(scroller: HTMLElement, band: PageRange): void {
    const selected = this.selected();
    const isInside = selected.first >= band.first && selected.end <= band.end;
    // All the document is on no page.
    if (
      !isSameRange(selected, NO_PAGES) &&
      !isInside &&
      !isAllSelected(document.getSelection(), scroller)
    ) {
      dropSelection(scroller);
    }
  }

  private noteKind(kind: WjPdfNote['kind']): string {
    return this.inputs?.noteKind(kind) ?? kind;
  }

  private followTools(scroller: HTMLElement): () => void {
    const { hosts, notes, arrivedPages: pages } = this;
    return followTools(
      {
        scroller,
        hosts,
        notes,
        views: this.noteViews,
        drawn: this.notesDrawn,
        left: this.pagesLeft,
        kindName: (kind) => this.noteKind(kind),
        pageOf: (index) => pages.get(index) ?? null,
        watch: this.watch,
        pageCount: () => untracked(this.pageCount),
        turnOf: (index) => {
          const page = pages.get(index);
          return page ? (pageViewport(page, 1, this.turn()).rotation as WjPdfRotation) : null;
        },
        placeOn: (index, box, [x, y]) => {
          const page = pages.get(index);
          return page ? placeIn(page, this.turn(), box, { x, y }) : null;
        },
      },
      (problem) => this.config.warn?.(problem),
    );
  }

  private warnOfCopy(missing: number): void {
    this.config.warn?.(
      `The copied text is without ${missing} of the selected pages: ` +
        'their text is not ready, or cannot be read.',
    );
  }

  private startWatches(scroller: HTMLElement, drawScale: DrawScale): (() => void)[] {
    let drawn: PDFDocumentProxy | null = null;
    let seen: { readonly document: PDFDocumentProxy | null; readonly band: PageRange } | null =
      null;
    return [
      this.watch(this.loader.state, (state) => this.tell(state)),
      this.watch(this.status, (status) => {
        if (status !== 'loading' && status !== 'ready') {
          this.presentation.stop();
        }
      }),
      this.watch(this.search.asked, ({ query }) => {
        if (!query) {
          this.places.endSearch();
        }
        this.search.update();
      }),
      this.watch(this.outline.asked, () => this.outline.update()),
      this.watch(this.ready, () => {
        this.details.update();
        this.layers.update();
      }),
      this.watch(this.place.page, () => this.outline.pageChanged()),
      this.watch(this.search.marks, (marks) => this.marks.update(marks)),
      // A new object when one of them changes.
      this.watch(
        computed(() => ({
          document: this.document(),
          rotation: this.turn(),
          ratio: drawScale.ratio(),
          layers: this.layers.look(),
          colors: this.pageColors(),
        })),
        () => this.thumbnails.update(),
      ),
      this.watch(
        computed(() => ({ document: this.document(), band: this.band() })),
        (now) => {
          const before = now.document === seen?.document ? seen.band : NO_PAGES;
          seen = now;
          if (!isSameRange(now.band, NO_PAGES)) {
            this.selectOnlyIn(scroller, now.band);
          }
          // The first band is no turn.
          this.pagesTurned.set(isSameRange(before, NO_PAGES) ? NO_PAGES : now.band);
        },
      ),
      this.watch(this.pageColors, (colors) => dressPages(scroller, colors)),
      () => dressPages(scroller, null),
      // A new object each time: the app may give twice the same wrong page.
      this.watch(
        () => ({ known: this.exchange.known(), page: this.place.page() }),
        ({ known, page }) => {
          if (known !== null && !Object.is(known, page)) {
            // First, because the app may answer to the event with another page.
            this.exchange.announced(page);
            this.events.pageChanged(page);
          }
        },
      ),
      // With the document: the next one may have the same zoom, and its first drawing is at once.
      this.watch(
        () => ({ document: this.document(), zoom: this.zoomToDraw() }),
        ({ document, zoom }) => {
          if (document !== drawn) {
            drawn = document;
            drawScale.reset();
          }
          drawScale.follow(zoom);
        },
      ),
    ];
  }

  private tell(state: LoadState): void {
    if (state.status === 'ready') {
      this.events.loaded({ pageCount: state.document.numPages });
    } else if (state.status === 'failed') {
      this.events.failed(state.error);
    } else if (state.status === 'password') {
      this.events.passwordRequired(state.request);
    }
  }

  private mount(ready: ReadyState, index: number, host: HTMLElement): () => void {
    const { document, TextLayer } = ready;
    const isNear = computed(() => isIn(this.range(), index));
    const notes = computed(
      () => (isNear() ? (this.shownNotes().get(index + 1) ?? NO_NOTES) : NO_NOTES),
      { equal: isSameNotes },
    );
    const filter = new ColorFilter(host);
    const stopColors = this.watch(this.pageColors, (colors) => filter.set(colors));
    const unmount = mountPage(document, index, host, {
      queue: this.queue,
      scale: this.scale,
      layers: this.layers.look,
      isNear,
      textLinks: this.textLinks,
      watch: this.watch,
      isOpen: () => untracked(this.document) === document,
      sized: (size, page) => {
        this.arrivedPages.set(index, page);
        this.keepSize(index, size);
      },
      showNotes: (sheet, page) =>
        showNotes(sheet, page, {
          notes,
          picked: this.notes.picked,
          part: this.notesPart,
          watch: this.watch,
          views: this.noteViews,
          drawn: () => {
            this.noteFocus.check();
            this.notesDrawn.forEach((told) => told(index + 1));
          },
          kindName: (kind) => this.noteKind(kind),
          // The pages are of a document that the inputs gave.
          texts: () => this.inputs!.noteTexts(),
          turn: this.turn,
          actions: this.notes,
          frameRemoved: () => this.focus?.check(),
        }),
      failed: (cause) => this.pageFailed(index + 1, cause),
      TextLayer,
      textFailed: (cause) =>
        this.config.warn?.(
          `The text of page ${index + 1} cannot be selected: ${String(withoutSecrets(cause))}`,
        ),
      textShown: (text) => this.marks.add(index, text),
      notShown: (isNotShown) => this.keepNotShown(index, isNotShown),
      follow: (target) => this.followLink(document, target, () => this.focus?.give(target.index)),
      linkToPage: (page) => this.inputs?.linkToPage(page) ?? String(page),
      linksWarn: (problem) => this.config.warn?.(`Page ${index + 1}: ${problem}`),
      structureWarn: (problem) => this.config.warn?.(`Page ${index + 1}: ${problem}`),
      linksRemoved: () => this.focus?.check(),
      focusLost: () => this.focus?.give(index),
      ended: () => this.details.read(),
    });
    return () => {
      stopColors();
      filter.set(null);
      unmount();
    };
  }

  /** Whether a page, from 0, is in the DOM to be drawn. */
  private isRead(index: number): boolean {
    return isIn(untracked(this.range), index) && [...this.hosts.values()].includes(index);
  }

  private keepNotShown(index: number, isNotShown: boolean): void {
    untracked(() => {
      const failed = new Set(this.failedPages());
      if (failed.has(index) !== isNotShown) {
        failed[isNotShown ? 'add' : 'delete'](index);
        this.failedPages.set(failed);
      }
    });
  }

  /** A new layout only when the size, as the file gives it, is not the one in use. */
  private keepSize(index: number, size: Size): void {
    untracked(() => {
      const { width, height } = this.fileSizes()[index];
      if (width !== size.width || height !== size.height) {
        this.lateSizes.set(new Map(this.lateSizes()).set(index, size));
      }
    });
  }

  private pageFailed(page: number, cause: unknown): void {
    this.events.pageFailed({ page, cause: withoutSecrets(cause) });
  }

  /** Only the last inputs remain. The next `attach` takes their page for a request. */
  private forget(): void {
    untracked(() =>
      batch(() => {
        this.close();
        this.search.update();
        this.outline.update();
        this.details.update();
        this.thumbnails.update();
        this.exchange.forget();
        this.applied = null;
        this.scroller = null;
      }),
    );
  }
}
