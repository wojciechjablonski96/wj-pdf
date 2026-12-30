import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { resolveDestination, type Target } from './destinations';
import { withoutSecrets } from './errors';
import { TIME_LIMIT } from './page-canvas';
import { pageViewport } from './page-viewport';
import { startTimeLimit } from './time-limit';

/** On the `div` with the links of a page. Each area of a link is a `span` in it. */
export const LINKS_CLASS = 'wj-pdf-links';

/** The areas shown for each page, and the characters of a name: a file can have any number (D15). */
export const MAX_AREAS = 5000;
const MAX_NAME = 200;

const SCHEMES: readonly string[] = ['http:', 'https:', 'mailto:', 'tel:'];

/** `Hidden`, in the flags of an annotation. */
const HIDDEN = 2;

/** Of an address, in characters. */
const MAX_ADDRESS = 8192;

/** The numbers of an area in `quadPoints`: four corners. */
const QUAD = 8;

export interface LinkOptions {
  /** The reader follows a link inside the document. */
  readonly follow: (target: Target) => void;
  /** Some links are missing. The page can be read without them. */
  readonly warn: (problem: string) => void;
  /** Whether the document is still the open one. */
  readonly isOpen: () => boolean;
  /** In milliseconds. After it, the links known by then are shown. */
  readonly timeLimit?: number;
}

/** What is used of an annotation of pdf.js, which gives it without a type. Nobody has checked it. */
interface Annotation {
  readonly subtype?: string;
  readonly annotationFlags?: number;
  /** pdf.js refuses some addresses. The one that the file wrote, `unsafeUrl`, is never read. */
  readonly url?: string;
  readonly dest?: unknown;
  readonly rect?: ArrayLike<number>;
  readonly quadPoints?: ArrayLike<number> | null;
  readonly overlaidText?: string;
  readonly contentsObj?: { readonly str?: string };
}

/** In parts of the page, from 0 to 1. */
interface Area {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const WHOLE: Area = { left: 0, top: 0, right: 1, bottom: 1 };

interface Link {
  readonly box: Area;
  readonly areas: readonly Area[];
  /** What the file says of it, or an empty text. */
  readonly name: string;
  /** An address that was checked, or `null` for a link inside the document. */
  readonly href: string | null;
  readonly dest: unknown;
  /** Known later, and only for a link inside the document. */
  target: Target | null;
}

/**
 * Puts the links of a page over its text, when all their destinations are known. They follow the size
 * of the page by themselves. Returns what removes them, at any moment: after that nothing is told.
 */
export function showLinks(
  document: PDFDocumentProxy,
  page: PDFPageProxy,
  host: HTMLElement,
  options: LinkOptions,
): () => void {
  const { timeLimit = TIME_LIMIT } = options;
  let isRemoved = false;
  let links: readonly Link[] = [];
  let layer: HTMLElement | null = null;
  let stopTimeLimit: () => void = () => undefined;

  const warn = (problem: string) => {
    if (!isRemoved && options.isOpen()) {
      options.warn(problem);
    }
  };
  const read = async () => {
    const annotations: readonly Annotation[] = await page.getAnnotations();
    const found = linksOf(annotations, pageViewport(page, 1));
    links = found.links;
    if (found.isCut) {
      warn(`It has more than ${MAX_AREAS} areas of links: the others are not shown.`);
    }
    await Promise.all(
      links.map(async (link) => {
        if (link.href === null) {
          link.target = await resolveDestination(document, link.dest);
        }
      }),
    );
  };
  const run = async () => {
    const isLate = new Promise<true>((resolve) => {
      stopTimeLimit = startTimeLimit(timeLimit, () => resolve(true));
    });
    if (await Promise.race([read(), isLate])) {
      warn(`Its links were not all read in ${timeLimit / 1000} seconds.`);
    }
    const shown = links.filter(({ href, target }) => href !== null || target);
    if (!isRemoved && options.isOpen() && shown.length) {
      layer = createLayer(shown, (target) => {
        if (options.isOpen()) {
          options.follow(target);
        }
      });
      host.append(layer);
    }
  };

  run()
    .catch((cause: unknown) => warn(`Its links cannot be read: ${String(withoutSecrets(cause))}`))
    .finally(() => stopTimeLimit());

  return () => {
    isRemoved = true;
    stopTimeLimit();
    layer?.remove();
  };
}

/** The links that may be shown, up to the limit, in the order of the file. */
function linksOf(
  annotations: readonly Annotation[],
  viewport: PageViewport,
): { readonly links: readonly Link[]; readonly isCut: boolean } {
  const links: Link[] = [];
  let count = 0;
  for (const annotation of annotations) {
    const link = linkOf(annotation, viewport);
    if (link) {
      count += link.areas.length;
      if (count > MAX_AREAS) {
        return { links, isCut: true };
      }
      links.push(link);
    }
  }
  return { links, isCut: false };
}

function linkOf(annotation: Annotation, viewport: PageViewport): Link | null {
  const { subtype, annotationFlags = 0, url, dest, rect } = annotation;
  if (subtype !== 'Link' || annotationFlags & HIDDEN) {
    return null;
  }
  const href = safeAddress(url);
  const box = rect ? areaOf(Array.from(rect), viewport) : null;
  if (!box || (href === null && !dest)) {
    return null;
  }
  const areas = areasOf(annotation, viewport) ?? [box];
  return areas.length ? { box, areas, name: nameOf(annotation), href, dest, target: null } : null;
}

/** The address as the browser reads it: what is checked is what the element gets. */
function safeAddress(address: unknown): string | null {
  if (typeof address !== 'string' || address.length > MAX_ADDRESS) {
    return null;
  }
  try {
    const { protocol, username, password, href } = new URL(address);
    // `https://bank.example@other.example` goes to the second, and looks like the first.
    return SCHEMES.includes(protocol) && !username && !password ? href : null;
  } catch {
    // Not a whole address: we do not know what it is relative to.
    return null;
  }
}

/** One for each piece of the link, for example its lines, or `null` when the file gives none. */
function areasOf({ quadPoints }: Annotation, viewport: PageViewport): Area[] | null {
  if (!quadPoints?.length) {
    return null;
  }
  const areas: Area[] = [];
  // One more than the limit is enough to know that there are too many.
  for (let at = 0; at + QUAD <= quadPoints.length && areas.length <= MAX_AREAS; at += QUAD) {
    const corners = Array.from({ length: QUAD }, (_, index) => quadPoints[at + index]);
    const across = corners.filter((_, index) => index % 2 === 0);
    const down = corners.filter((_, index) => index % 2 === 1);
    const area = areaOf(
      [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)],
      viewport,
    );
    if (area) {
      areas.push(area);
    }
  }
  return areas;
}

/** The part of a rectangle that is in the page, or `null` when nothing is. */
function areaOf(rect: readonly number[], viewport: PageViewport): Area | null {
  if (rect.length !== 4 || !rect.every((number) => Number.isFinite(number))) {
    return null;
  }
  const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1]);
  const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3]);
  const part = (value: number, whole: number) => Math.min(1, Math.max(0, value / whole));
  const area = {
    left: part(Math.min(x1, x2), viewport.width),
    top: part(Math.min(y1, y2), viewport.height),
    right: part(Math.max(x1, x2), viewport.width),
    bottom: part(Math.max(y1, y2), viewport.height),
  };
  return area.right > area.left && area.bottom > area.top ? area : null;
}

function nameOf({ overlaidText, contentsObj }: Annotation): string {
  return shortName(overlaidText) || shortName(contentsObj?.str);
}

function shortName(text = ''): string {
  return text.trim().slice(0, MAX_NAME).replace(/\s+/g, ' ');
}

function createLayer(links: readonly Link[], follow: (target: Target) => void): HTMLElement {
  const layer = document.createElement('div');
  layer.className = LINKS_CLASS;
  layer.append(...links.map((link) => createLink(link, follow)));
  return layer;
}

/** Only attributes are set, never HTML: the texts come from the file. */
function createLink(link: Link, follow: (target: Target) => void): HTMLElement {
  const { box, areas, href, target } = link;
  const element = document.createElement('a');
  element.draggable = false;
  place(element, box, WHOLE);
  if (target) {
    const page = target.index + 1;
    element.href = `#page=${page}`;
    element.ariaLabel = link.name || String(page);
    // Never in a new tab, where the app would start again from its first page.
    element.addEventListener('click', (event) => {
      event.preventDefault();
      follow(target);
    });
    element.addEventListener('auxclick', (event) => {
      if (event.button === 1) {
        event.preventDefault();
      }
    });
  } else if (href !== null) {
    element.href = href;
    element.ariaLabel = link.name || shortName(href);
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
  }
  for (const area of areas) {
    place(element.appendChild(document.createElement('span')), area, box);
  }
  return element;
}

/** In parts of what is around it, so that a zoom changes nothing. */
function place({ style }: HTMLElement, area: Area, around: Area): void {
  const width = around.right - around.left;
  const height = around.bottom - around.top;
  style.left = `${((area.left - around.left) / width) * 100}%`;
  style.top = `${((area.top - around.top) / height) * 100}%`;
  style.width = `${((area.right - area.left) / width) * 100}%`;
  style.height = `${((area.bottom - area.top) / height) * 100}%`;
}
