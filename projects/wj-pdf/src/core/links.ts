import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { safeAddress, shortText } from './addresses';
import { resolveDestination, type Target } from './destinations';
import { withoutSecrets } from './errors';
import { pageViewport } from './page-viewport';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

/** On the `div` with the links of a page. Each area of a link is a `span` in it. */
export const LINKS_CLASS = 'wj-pdf-links';

/** The areas shown for each page, and the characters of a name: a file can have any number (D15). */
export const MAX_AREAS = 5000;
const MAX_NAME = 200;

const TOO_MANY = `It has more than ${MAX_AREAS} areas of links: the others are not shown.`;

/** `Hidden`, in the flags of an annotation. */
const HIDDEN = 2;

/** The numbers of an area in `quadPoints`: four corners. */
const QUAD = 8;

export interface LinkOptions {
  /** The reader follows a link inside the document. */
  readonly follow: (target: Target) => void;
  /** The name of a link to a page, from 1, when the file gives none. */
  readonly linkToPage: (page: number) => string;
  /** Some links are missing. The page can be read without them. */
  readonly warn: (problem: string) => void;
  /** The links are in the page, by the ids of their annotations, or it has none. */
  readonly shown?: (links: ReadonlyMap<string, HTMLElement>) => void;
  /** Whether the document is still the open one. */
  readonly isOpen: () => boolean;
  /** In milliseconds. After it, the links known by then are shown. */
  readonly timeLimit?: number;
}

/** What is used of an annotation of pdf.js, which gives it without a type. Nobody has checked it. */
interface Annotation {
  readonly id?: string;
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
export interface Area {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A link of ours, in the place of an address that somebody wrote in the text. */
export interface WrittenLink {
  readonly written: string;
  /** It was checked. */
  readonly href: string;
  readonly area: Area;
}

/** The links of a page, in the DOM or on their way. */
export interface PageLinks {
  /** Puts these after the links of the file, which must be there: a link of the file wins (S6). */
  readonly addWritten: (links: readonly WrittenLink[]) => void;
  /** Takes them away. Whether one of them had the focus. */
  readonly removeWritten: () => boolean;
  readonly remove: () => void;
}

const WHOLE: Area = { left: 0, top: 0, right: 1, bottom: 1 };

interface Link {
  /** Of its annotation: the structure of the file calls it so. */
  readonly id: string;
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
 * of the page by themselves. They can be removed at any moment: after that nothing is told.
 */
export function showLinks(
  document: PDFDocumentProxy,
  page: PDFPageProxy,
  host: HTMLElement,
  options: LinkOptions,
): PageLinks {
  const { timeLimit = TIME_LIMIT } = options;
  const layer = createLayer();
  let isRemoved = false;
  let links: readonly Link[] = [];
  let areas: readonly Area[] = [];
  let written: readonly HTMLElement[] = [];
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
      warn(TOO_MANY);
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
    if (isRemoved || !options.isOpen()) {
      return;
    }
    const elements = new Map(shown.map((link) => [link, createLink(link, options)]));
    areas = shown.flatMap((link) => link.areas);
    if (elements.size) {
      layer.append(...elements.values());
      host.append(layer);
    }
    options.shown?.(new Map([...elements].map(([{ id }, element]) => [id, element])));
  };

  run()
    .catch((cause: unknown) => {
      warn(`Its links cannot be read: ${String(withoutSecrets(cause))}`);
      if (!isRemoved && options.isOpen()) {
        // The structure of the page waits for them.
        options.shown?.(new Map());
      }
    })
    .finally(() => stopTimeLimit());

  return {
    addWritten: (found) => {
      const free = withoutHidden(found).filter(
        ({ area }) => !areas.some((other) => isTouching(area, other)),
      );
      const room = MAX_AREAS - areas.length;
      if (free.length > room) {
        warn(TOO_MANY);
      }
      written = free.slice(0, room).map((link) => createWritten(link));
      if (written.length) {
        layer.append(...written);
        // To move it takes the focus away from its links.
        if (!layer.isConnected) {
          host.append(layer);
        }
      }
    },
    removeWritten: () => {
      const { activeElement } = layer.getRootNode() as Document | ShadowRoot;
      const hadFocus = written.some((element) => element === activeElement);
      written.forEach((element) => element.remove());
      written = [];
      if (!layer.childElementCount) {
        layer.remove();
      }
      return hadFocus;
    },
    remove: () => {
      isRemoved = true;
      stopTimeLimit();
      layer.remove();
    },
  };
}

/**
 * Without the addresses that are one over the other, for nobody knows which one the reader sees. The
 * same address twice is one: the letters of a bold text are often drawn again beside themselves.
 */
function withoutHidden(links: readonly WrittenLink[]): WrittenLink[] {
  return links.filter(
    ({ area, href }, index) =>
      !links.some(
        (other, at) =>
          at !== index && isOver(area, other.area) && (other.href !== href || at < index),
      ),
  );
}

/** Whether they have in common more than a half of the smaller one. Two lines that touch have less. */
function isOver(one: Area, other: Area): boolean {
  const width = Math.min(one.right, other.right) - Math.max(one.left, other.left);
  const height = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
  return width > 0 && height > 0 && width * height * 2 > Math.min(sizeOf(one), sizeOf(other));
}

function sizeOf({ left, top, right, bottom }: Area): number {
  return (right - left) * (bottom - top);
}

function isTouching(one: Area, other: Area): boolean {
  return (
    one.left < other.right &&
    other.left < one.right &&
    one.top < other.bottom &&
    other.top < one.bottom
  );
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
  const { id = '', subtype, annotationFlags = 0, url, dest, rect } = annotation;
  if (subtype !== 'Link' || annotationFlags & HIDDEN) {
    return null;
  }
  const href = safeAddress(url);
  const box = rect ? areaOf(Array.from(rect), viewport) : null;
  if (!box || (href === null && !dest)) {
    return null;
  }
  const areas = areasOf(annotation, viewport) ?? [box];
  return areas.length
    ? { id, box, areas, name: nameOf(annotation), href, dest, target: null }
    : null;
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
  return shortText(overlaidText, MAX_NAME) || shortText(contentsObj?.str, MAX_NAME);
}

/** Only attributes are set, never HTML: the texts come from the file. */
function createLayer(): HTMLElement {
  const layer = document.createElement('div');
  layer.className = LINKS_CLASS;
  return layer;
}

function createWritten({ written, href, area }: WrittenLink): HTMLElement {
  const element = document.createElement('a');
  element.draggable = false;
  place(element, area, WHOLE);
  goTo(element, href, shortText(written, MAX_NAME));
  place(element.appendChild(document.createElement('span')), area, area);
  return element;
}

/** To the web, or to a program of the reader. */
function goTo(element: HTMLAnchorElement, href: string, name: string): void {
  element.href = href;
  element.ariaLabel = name || shortText(href, MAX_NAME);
  // As the browser opens it: a letter that only looks like another one is seen.
  element.title = href;
  element.target = '_blank';
  element.rel = 'noopener noreferrer';
}

function createLink(link: Link, options: LinkOptions): HTMLElement {
  const { box, areas, href, target } = link;
  const element = document.createElement('a');
  element.draggable = false;
  place(element, box, WHOLE);
  if (target) {
    const page = target.index + 1;
    element.href = `#page=${page}`;
    element.ariaLabel = link.name || options.linkToPage(page);
    // Never in a new tab, where the app would start again from its first page.
    element.addEventListener('click', (event) => {
      event.preventDefault();
      if (options.isOpen()) {
        options.follow(target);
      }
    });
    element.addEventListener('auxclick', (event) => {
      if (event.button === 1) {
        event.preventDefault();
      }
    });
  } else if (href !== null) {
    goTo(element, href, link.name);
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
