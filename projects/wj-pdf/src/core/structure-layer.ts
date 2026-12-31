import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { withoutSecrets } from './errors';
import { StructTree, type StructElement } from './struct-tree';
import type { ShownText } from './text-layer';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

/** On the `div` with the structure of a page. */
const STRUCTURE_CLASS = 'wj-pdf-structure';

/**
 * The documents with a structure that did not come in time, or that is too large. It can be a trap, that
 * keeps the worker or the page busy: nothing more is asked for.
 */
const refused = new WeakSet<PDFDocumentProxy>();

/** How much pdf.js stretches a piece, to be as wide as in the drawing. */
const SCALE = '--scale-x';

let lastId = 0;

/** An id that no other viewer has: those of pdf.js are the same in two viewers of one document. */
function idOf(element: HTMLElement): string {
  lastId += 1;
  element.id ||= `wj-pdf-part-${lastId}`;
  return element.id;
}

/** What is needed of the text. */
type MarkedText = Pick<ShownText, 'container' | 'pieces' | 'marks'>;

/** The place of a link in the text. */
interface LinkPlace {
  /** The id of its annotation. */
  readonly link: string;
  /** Takes the `<a>`, which is with the other links of the page. */
  readonly owner: HTMLElement;
  readonly lang: string;
  /** What the file writes there. */
  readonly pieces: HTMLElement[];
}

export interface StructureOptions {
  /** Whether the document is still the open one. */
  readonly isOpen: () => boolean;
  /** The structure is missing. The page can be read without it. */
  readonly warn: (problem: string) => void;
  /** In milliseconds. */
  readonly timeLimit?: number;
}

/**
 * Tells the screen readers what the parts of a page are, when the file says it: headings, lists, tables,
 * pictures. It is a tree of empty elements before the text, and each one takes its pieces with
 * `aria-owns`: the text stays as it is, for the selection and the search (A7).
 *
 * It is asked for once, when the page has its text and its links. The links may leave and come back.
 */
export class StructureLayer {
  private text: MarkedText | null = null;
  private links: ReadonlyMap<string, HTMLElement> | null = null;
  private places: readonly LinkPlace[] = [];
  private layer: HTMLElement | null = null;
  private isAsked = false;
  private isRemoved = false;

  constructor(
    private readonly document: PDFDocumentProxy,
    private readonly page: PDFPageProxy,
    private readonly options: StructureOptions,
  ) {}

  /** The text is in the page. */
  addText(text: MarkedText): void {
    this.text = text;
    this.askOnce();
  }

  /** The links are in the page, by the ids of their annotations. There may be none. */
  addLinks(links: ReadonlyMap<string, HTMLElement>): void {
    this.links = links;
    this.places.forEach((place) => takeLink(place, links.get(place.link)));
    this.askOnce();
  }

  /** The links have left the page: their text is read again. */
  removeLinks(): void {
    this.links = null;
    this.places.forEach((place) => takeLink(place, undefined));
  }

  /** The page goes away. */
  remove(): void {
    this.isRemoved = true;
    this.layer?.remove();
    // A tree that never comes keeps this object, and not the page.
    this.text = null;
    this.links = null;
    this.layer = null;
    this.places = [];
  }

  private askOnce(): void {
    if (!this.text?.marks.hasIds || !this.links || this.isAsked || refused.has(this.document)) {
      return;
    }
    this.isAsked = true;
    this.ask().catch((cause: unknown) =>
      this.warn(`Its structure cannot be read: ${String(withoutSecrets(cause))}`),
    );
  }

  private async ask(): Promise<void> {
    const { timeLimit = TIME_LIMIT } = this.options;
    let stopTimeLimit: () => void = () => undefined;
    const isLate = new Promise<'late'>((resolve) => {
      stopTimeLimit = startTimeLimit(timeLimit, () => resolve('late'));
    });
    // The time passes also when the page has left: the worker is busy for the others too.
    const answer = await Promise.race([this.page.getStructTree(), isLate]).finally(() =>
      stopTimeLimit(),
    );
    if (answer === 'late') {
      this.refuse(`did not come in ${timeLimit / 1000} seconds`);
      return;
    }
    if (!answer || !this.text || !this.options.isOpen()) {
      return;
    }
    const tree = new StructTree(answer);
    if (tree.isTooLarge) {
      this.refuse('is too large');
      return;
    }
    this.show(tree, this.text);
  }

  private show(tree: StructTree, { container, pieces, marks }: MarkedText): void {
    const texts = new Map<string, HTMLElement[]>();
    const owners = marks.owners((id) => tree.isClaimed(id));
    pieces.forEach((piece, index) => {
      const owner = owners[index];
      // One without letters is not in the page.
      if (owner && piece.parentNode) {
        const known = texts.get(owner);
        if (known) {
          known.push(piece);
        } else {
          texts.set(owner, [piece]);
        }
      }
    });
    const structure = tree.build({
      hasText: (id) => texts.has(id),
      isMarked: (id) => marks.isOne(id),
    });
    if (!structure) {
      return;
    }
    const decorations = marks.decorations();
    pieces.forEach((piece, index) => {
      if (decorations[index]) {
        piece.ariaHidden = 'true';
      }
    });
    const { layer, places, languages } = createLayer(structure, texts, container.lang);
    addLanguages(languages);
    this.layer = layer;
    this.places = places;
    places.forEach((place) => takeLink(place, this.links?.get(place.link)));
    container.before(layer);
  }

  private refuse(reason: string): void {
    refused.add(this.document);
    // Also when the page has left: the pages after it have no structure.
    if (this.options.isOpen()) {
      this.options.warn(`Its structure ${reason}. No other is asked for in this document.`);
    }
  }

  private warn(problem: string): void {
    if (!this.isRemoved && this.options.isOpen()) {
      this.options.warn(problem);
    }
  }
}

/** Puts a link in its place, or takes it away. */
function takeLink({ owner, lang, pieces }: LinkPlace, link: HTMLElement | undefined): void {
  if (link) {
    owner.setAttribute('aria-owns', idOf(link));
  } else {
    owner.removeAttribute('aria-owns');
  }
  // The link says it already. If not, both are read: twice is better than never.
  const isSaid = !!link && sameText(pieces.map((piece) => piece.textContent).join(''), link);
  pieces.forEach((piece) => (piece.ariaHidden = isSaid ? 'true' : null));
  // Not of a name that is ours, such as "Page 4".
  if (isSaid && lang) {
    link.lang = lang;
  }
}

function sameText(text: string, { ariaLabel }: HTMLElement): boolean {
  const letters = (value: string) => value.replace(/\s+/g, '');
  return letters(text) === letters(ariaLabel ?? '');
}

/** A child of an element that waits to be created. */
interface Waiting {
  readonly parent: HTMLElement;
  readonly child: StructElement['children'][number];
  readonly lang: string;
  readonly place: LinkPlace | null;
}

interface Layer {
  readonly layer: HTMLElement;
  readonly places: readonly LinkPlace[];
  /** The pieces in another language than the document. */
  readonly languages: ReadonlyMap<HTMLElement, string>;
}

/** Only attributes are set, never HTML: the texts come from the file. */
function createLayer(
  structure: StructElement,
  texts: ReadonlyMap<string, readonly HTMLElement[]>,
  lang: string,
): Layer {
  const layer = document.createElement('div');
  layer.className = STRUCTURE_CLASS;
  layer.lang = lang;
  const places: LinkPlace[] = [];
  const languages = new Map<HTMLElement, string>();
  const waiting: Waiting[] = [];
  // One at a time: a call with a very long list of arguments fails.
  const wait = (children: StructElement['children'], around: Omit<Waiting, 'child'>) =>
    [...children].reverse().forEach((child) => waiting.push({ ...around, child }));
  wait(structure.children, { parent: layer, lang, place: null });
  // In the order of the document: the text of a link is compared with its name.
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const { parent, child, lang: around, place: link } = next;
    const element = parent.appendChild(document.createElement('span'));
    if (Array.isArray(child)) {
      const pieces = child.flatMap((id) => texts.get(id) ?? []);
      pieces.forEach((piece) => {
        // pdf.js says that it is nothing.
        piece.removeAttribute('role');
        if (around !== lang) {
          languages.set(piece, around);
        }
        link?.pieces.push(piece);
      });
      element.setAttribute('aria-owns', pieces.map(idOf).join(' '));
      continue;
    }
    describe(element, child);
    const inner = child.lang ?? around;
    let place = link;
    if (child.link !== undefined) {
      const owner = element.appendChild(document.createElement('span'));
      place = { link: child.link, owner, lang: inner, pieces: [] };
      places.push(place);
    }
    wait(child.children, { parent: element, lang: inner, place });
  }
  return { layer, places, languages };
}

/**
 * The screen readers take the language from around a piece, not from what owns it. The browser takes from
 * it the letters too, which are wider or narrower: each piece keeps the width that pdf.js has given it.
 */
function addLanguages(languages: ReadonlyMap<HTMLElement, string>): void {
  const pieces = [...languages.keys()];
  const before = pieces.map(widthOf);
  languages.forEach((lang, piece) => (piece.lang = lang));
  const after = pieces.map(widthOf);
  pieces.forEach(({ style }, index) => {
    const ratio = before[index] / after[index];
    if (Number.isFinite(ratio) && ratio > 0 && ratio !== 1) {
      const scale = Number(style.getPropertyValue(SCALE) || 1);
      style.setProperty(SCALE, String(scale * ratio));
    }
  });
}

/** Without what turns and stretches it. */
const widthOf = (piece: HTMLElement) => Number.parseFloat(getComputedStyle(piece).width);

function describe(element: HTMLElement, { role, lang, ...known }: StructElement): void {
  element.role = role;
  // An empty one would say that nobody knows it, and hide the one around.
  if (lang) {
    element.lang = lang;
  }
  element.ariaLabel = known.label ?? null;
  element.ariaLevel = known.level?.toString() ?? null;
  element.ariaRowSpan = known.rowSpan?.toString() ?? null;
  element.ariaColSpan = known.colSpan?.toString() ?? null;
}
