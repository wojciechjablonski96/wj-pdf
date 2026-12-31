import type { PDFDocumentProxy, PDFPageProxy, TextLayer } from 'pdfjs-dist';

import type { Target } from './destinations';
import type { LayersLook } from './file-layers';
import type { Size } from './layout';
import { showLinks, type PageLinks } from './links';
import { PageCanvas } from './page-canvas';
import { pageSize } from './page-viewport';
import type { RenderQueue } from './render-queue';
import type { Signal } from './signals';
import { StructureLayer } from './structure-layer';
import { showText } from './text-layer';
import { TextLinks } from './text-links';
import { startTimeLimit, TIME_LIMIT } from './time-limit';
import type { Watch } from './watch';

/**
 * On the host of a page that waits: it is near, no drawing is in view, and the page or a drawing may
 * still come. The styles cannot know it: a page that failed has no drawing either.
 */
const WAITING = 'wj-pdf-waiting';

export interface MountOptions {
  readonly queue: RenderQueue;
  /** The scale to draw for, or 0 while it is unknown. */
  readonly scale: Signal<number>;
  /** What to show of the layers of the file. `null` while it is not known, and then the page waits. */
  readonly layers: Signal<LayersLook | null>;
  /** Whether the page is near the window. If not, a selection keeps it, and only its text is needed. */
  readonly isNear: Signal<boolean>;
  /** Whether the addresses written in the text are links. Never while the pages have no size. */
  readonly textLinks: Signal<boolean>;
  readonly watch: Watch;
  /**
   * Whether the document is still the open one. Closing it rejects the pages that wait, before
   * anybody has the time to unmount them.
   */
  readonly isOpen: () => boolean;
  /** The size of the page, also when it arrives after the page was unmounted. */
  readonly sized: (size: Size, page: PDFPageProxy) => void;
  /** The page is not drawn until now. Told once; the page may still be drawn later. */
  readonly failed: (cause: unknown) => void;
  readonly TextLayer: typeof TextLayer;
  /**
   * Whether the reader sees an empty paper that nothing will fill: the last try has failed, and no
   * drawing is in view. Told at the start, and at each change until the page is unmounted.
   */
  readonly notShown: (isNotShown: boolean) => void;
  /** The text of the page is in the DOM. Returns what to call when it goes away. */
  readonly textShown?: (text: HTMLElement) => () => void;
  /** The text of the page cannot be read. Its drawing stays. */
  readonly textFailed: (cause: unknown) => void;
  /** The reader follows a link inside the document. */
  readonly follow: (target: Target) => void;
  /** The name of a link to a page, from 1, when the file gives none. */
  readonly linkToPage: (page: number) => string;
  /** Some links of the page are missing. Its drawing and its text stay. */
  readonly linksWarn: (problem: string) => void;
  /** The page does not say what its parts are. Everything else stays. */
  readonly structureWarn: (problem: string) => void;
  /** Keeps the notes of the page over it, from its first drawing on. Returns what takes them away. */
  readonly showNotes?: (sheet: HTMLElement, page: PDFPageProxy) => () => void;
  /** The page stays, and its links have left the DOM. */
  readonly linksRemoved: () => void;
  /** The page stays near, and a link that had the focus has left the DOM. */
  readonly focusLost: () => void;
  /** A drawing has ended, well or badly. */
  readonly ended?: () => void;
  /** In milliseconds: for the page to arrive, for each drawing, for the text, and for the links. */
  readonly timeLimit?: number;
}

/**
 * What holds the drawing, the notes, the text and the links: the page as the file gives it. The styles turn it
 * inside its host, which has the size of the turned page, so a turn draws nothing by itself (D16).
 */
function addSheet(host: HTMLElement, { width, height }: Size): HTMLElement {
  const sheet = host.ownerDocument.createElement('div');
  sheet.className = 'wj-pdf-sheet';
  sheet.style.setProperty('--wj-pdf-sheet-width', String(width));
  sheet.style.setProperty('--wj-pdf-sheet-height', String(height));
  host.append(sheet);
  return sheet;
}

/**
 * Draws a page of a document in its host, with its notes, its text and its links over it. `index` is from 0.
 * Returns what unmounts the page.
 */
export function mountPage(
  document: PDFDocumentProxy,
  index: number,
  host: HTMLElement,
  options: MountOptions,
): () => void {
  const { queue, scale, layers, isNear, watch, isOpen, timeLimit = TIME_LIMIT } = options;
  let isMounted = true;
  let isTold = false;
  let isNotShown: boolean | null = null;
  let release: () => void = () => undefined;
  const arrived = queue.expect();

  const state = { isNear: false, isExpected: true, isInView: false };
  const change = (changed: Partial<typeof state>) => {
    // The host may already have another page.
    if (!isMounted) {
      return;
    }
    Object.assign(state, changed);
    const isEmpty = state.isNear && !state.isInView;
    host.classList.toggle(WAITING, isEmpty && state.isExpected);
    const isLost = isEmpty && !state.isExpected && isOpen();
    if (isLost !== isNotShown) {
      isNotShown = isLost;
      options.notShown(isLost);
    }
  };
  const failed = (cause: unknown) => {
    arrived();
    change({ isExpected: false });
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
      arrived();
      return;
    }
    const size = pageSize(page);
    options.sized(size, page);
    if (!isMounted) {
      return;
    }
    const sheet = addSheet(host, size);
    const structure = new StructureLayer(document, page, {
      isOpen,
      warn: options.structureWarn,
      timeLimit,
    });
    const textLinks = new TextLinks(sheet, options.focusLost);
    let isTextStarted = false;
    const startText = () => {
      isTextStarted = true;
      return showText(page, sheet, {
        TextLayer: options.TextLayer,
        shown: (text) => {
          const gone = options.textShown?.(text.container);
          structure.addText(text);
          textLinks.setText(text);
          return () => gone?.();
        },
        failed: (cause) => {
          if (isOpen()) {
            options.textFailed(cause);
          }
        },
        timeLimit,
      });
    };
    let removeText: (() => void) | null = null;
    let links: PageLinks | null = null;
    let removeNotes: (() => void) | undefined;
    const startLinks = () =>
      showLinks(document, page, sheet, {
        follow: options.follow,
        linkToPage: options.linkToPage,
        warn: options.linksWarn,
        shown: (elements) => {
          structure.addLinks(elements);
          textLinks.setLinks(links);
        },
        isOpen,
        timeLimit,
      });
    // After the first drawing, which the reader waits for. A page that cannot be drawn has a text too.
    const ended = () => {
      if (!isMounted) {
        return;
      }
      options.ended?.();
      if (!isTextStarted) {
        // It may still wait in the queue, since the page was far.
        removeText?.();
        removeText = startText().cancel;
      }
      links ??= startLinks();
      removeNotes ??= options.showNotes?.(sheet, page);
    };
    const inView = (isInView: boolean) => change({ isInView });
    const canvas = new PageCanvas(sheet, page, queue, {
      kind: 'page',
      failed,
      ended,
      inView,
      timeLimit,
    });
    const wanted = () => ({
      isNear: isNear(),
      scale: scale(),
      layers: layers(),
      isLinked: options.textLinks(),
    });
    const stopWatch = watch(wanted, (now) => {
      if (!now.isNear) {
        canvas.destroy();
        // Only for the pages near the window: `Tab` goes to each link.
        if (links) {
          links.remove();
          links = null;
          textLinks.setLinks(null);
          structure.removeLinks();
          options.linksRemoved();
        }
        removeText ??= queue.add({ kind: 'text', index, start: startText });
        arrived();
        return;
      }
      textLinks.setWanted(now.isLinked);
      // Again after a failure: of a drawing, or of a page that came after its time limit.
      change({ isExpected: true });
      if (!now.layers) {
        // It could show what the app has just hidden.
        canvas.cancel();
      } else if (now.scale > 0) {
        canvas.draw(now.scale, now.layers);
      }
      // Only now: a framework runs this later, and the drawing is in the queue.
      arrived();
    });
    release = () => {
      stopWatch();
      removeText?.();
      links?.remove();
      textLinks.setLinks(null);
      removeNotes?.();
      structure.remove();
      canvas.destroy();
      sheet.remove();
    };
  };

  const stopNear = watch(isNear, (now) => change({ isNear: now }));
  document
    .getPage(index + 1)
    .finally(stopTimeLimit)
    .then(show)
    .catch(failed);

  return () => {
    isMounted = false;
    arrived();
    host.classList.remove(WAITING);
    stopNear();
    stopTimeLimit();
    release();
    release = () => undefined;
  };
}
