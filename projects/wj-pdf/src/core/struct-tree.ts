import { shortText } from './addresses';
import { languageOf } from './language';

/** An element of the file, as pdf.js gives it. Its types do not say it all, and nobody has checked it. */
export interface FileElement {
  readonly role: string;
  readonly children: readonly FileChild[];
  readonly alt?: unknown;
  readonly lang?: unknown;
  readonly scope?: unknown;
  readonly rowSpan?: unknown;
  readonly colSpan?: unknown;
}

interface FileLeaf {
  readonly type: string;
  readonly id: string;
}

type FileChild = FileElement | FileLeaf;

/** The most elements of a page. Over it, the page has no structure (A7). */
export const MAX_ELEMENTS = 5000;

/**
 * The most that is read of what the file declares: pdf.js gives a whole table on each page that it
 * crosses. A file of 2 KB can declare millions, with elements that are twice in their parents.
 */
export const MAX_DECLARED = 200_000;

const MAX_DESCRIPTION = 1000;
const MAX_SPAN = 1000;

/** What pdf.js puts before the id of an annotation, only in the structure. */
const ANNOTATION = 'pdfjs_internal_id_';

type Role =
  | 'blockquote'
  | 'caption'
  | 'cell'
  | 'code'
  | 'columnheader'
  | 'emphasis'
  | 'figure'
  | 'heading'
  | 'img'
  | 'list'
  | 'listitem'
  | 'note'
  | 'paragraph'
  | 'row'
  | 'rowgroup'
  | 'rowheader'
  | 'strong'
  | 'table';

/** An element for the screen readers. It has no text: it says which pieces of the page are its own. */
export interface StructElement {
  /** `null` for one that is there only for its language, or for its link. */
  role: Role | null;
  readonly level?: number;
  readonly label?: string;
  readonly lang?: string;
  readonly rowSpan?: number;
  readonly colSpan?: number;
  /** The id of the annotation of a link. */
  readonly link?: string;
  /** In the order of the document. A list has the ids of some pieces that follow each other. */
  readonly children: (StructElement | string[])[];
}

/** Where a role comes from: never from a text of the file. A `Map`, since a file can say `constructor`. */
const ROLES = new Map<string, { readonly role: Role; readonly level?: number }>([
  ['Title', { role: 'heading', level: 1 }],
  ['H', { role: 'heading', level: 2 }],
  ...[1, 2, 3, 4, 5, 6].map((level) => [`H${level}`, { role: 'heading', level }] as const),
  ['P', { role: 'paragraph' }],
  ['L', { role: 'list' }],
  ['LI', { role: 'listitem' }],
  ['Table', { role: 'table' }],
  ['THead', { role: 'rowgroup' }],
  ['TBody', { role: 'rowgroup' }],
  ['TFoot', { role: 'rowgroup' }],
  ['TR', { role: 'row' }],
  ['TH', { role: 'columnheader' }],
  ['TD', { role: 'cell' }],
  ['Caption', { role: 'caption' }],
  ['BlockQuote', { role: 'blockquote' }],
  ['Code', { role: 'code' }],
  ['Note', { role: 'note' }],
  ['Em', { role: 'emphasis' }],
  ['Strong', { role: 'strong' }],
]);

const CELLS = new Set(['TH', 'TD']);
const PICTURES = new Set(['Figure', 'Formula']);

/** The roles that make sense only in another one. */
const INSIDE = new Map<Role, readonly Role[]>([
  ['listitem', ['list']],
  ['rowgroup', ['table']],
  ['row', ['table', 'rowgroup']],
  ['cell', ['row']],
  ['columnheader', ['row']],
  ['rowheader', ['row']],
  ['caption', ['table', 'figure']],
]);

/** The roles that make sense only with some of those in them. */
const CONTAINERS: ReadonlySet<Role | null> = new Set<Role>(['list', 'table', 'rowgroup', 'row']);

/** What the text of the page has. */
export interface TextIds {
  /** Whether the page has a mark with this id, also with nothing to read in it, as a picture. */
  readonly isMarked: (id: string) => boolean;
  /** Whether it has a text to read. */
  readonly hasText: (id: string) => boolean;
}

/** An element with a role, and the one with a role that it is in. */
interface Placed {
  readonly element: StructElement;
  readonly file: FileElement;
  readonly around: Placed | null;
}

/** A part of the file that waits to be placed. */
interface Waiting {
  readonly child: FileChild;
  readonly target: StructElement;
  readonly around: Placed | null;
}

const isElement = (child: FileChild): child is FileElement => 'children' in child;
const isLeaf = (child: FileChild): child is FileLeaf => !isElement(child);

/** The elements of the file, each one after the one that it is in. */
interface Listed {
  readonly element: FileElement;
  readonly parent: FileElement | null;
}

/** `null` when they are too many. */
function elementsOf(root: FileElement): Listed[] | null {
  const all: Listed[] = [{ element: root, parent: null }];
  let count = 1;
  // The list grows meanwhile: a file decides how deep it is.
  for (const { element } of all) {
    count += element.children.length;
    if (count > MAX_DECLARED) {
      return null;
    }
    for (const child of element.children) {
      if (isElement(child)) {
        all.push({ element: child, parent: element });
      }
    }
  }
  return all;
}

/** The ids that only one element claims. */
function claimedOnce(elements: readonly Listed[]): Set<string> {
  const once = new Set<string>();
  const seen = new Set<string>();
  for (const { element } of elements) {
    for (const child of element.children) {
      if (!isElement(child)) {
        once[seen.has(child.id) ? 'delete' : 'add'](child.id);
        seen.add(child.id);
      }
    }
  }
  return once;
}

/** Only of a picture: for the others pdf.js gives here also a text that replaces theirs. */
function descriptionOf({ role, alt }: FileElement): string {
  return PICTURES.has(role) ? shortText(alt, MAX_DESCRIPTION) : '';
}

function headerOf({ scope }: FileElement, row: Placed | null): Role {
  if (typeof scope === 'string') {
    return scope === 'Row' ? 'rowheader' : 'columnheader';
  }
  return row?.around?.file.role === 'TBody' ? 'rowheader' : 'columnheader';
}

function spanOf(span: unknown): number | undefined {
  return Number.isInteger(span) && Number(span) > 1 ? Math.min(Number(span), MAX_SPAN) : undefined;
}

function addPiece({ children }: StructElement, id: string): void {
  const last = children.at(-1);
  if (Array.isArray(last)) {
    last.push(id);
  } else {
    children.push([id]);
  }
}

/** Takes the role from a list without items, a table without rows, a row without cells. */
function removeEmptyRoles(placed: readonly Placed[]): void {
  const filled = new Set<StructElement>();
  // From the inside out.
  for (const { element, around } of [...placed].reverse()) {
    if (CONTAINERS.has(element.role) && !filled.has(element)) {
      element.role = null;
    } else if (around && element.role !== 'caption' && element.role && INSIDE.has(element.role)) {
      filled.add(around.element);
    }
  }
  placed
    .filter(({ element, around }) => element.role === 'caption' && !around?.element.role)
    .forEach(({ element }) => (element.role = null));
}

/** The structure of a page, from the one that the file declares. */
export class StructTree {
  /** Nothing is read of one that declares so much. */
  readonly isTooLarge: boolean;
  private readonly elements: readonly Listed[];
  private readonly claimed: ReadonlySet<string>;
  /** The elements with something of this page, and among them those with a text. */
  private readonly kept = new Set<FileElement>();
  private readonly withText = new Set<FileElement>();

  constructor(private readonly root: FileElement) {
    const elements = elementsOf(root);
    this.isTooLarge = !elements;
    this.elements = elements ?? [];
    this.claimed = claimedOnce(this.elements);
  }

  /** Whether an element, and no other, claims what has this id. */
  isClaimed(id: string): boolean {
    return this.claimed.has(id);
  }

  /** `null` when nothing of the page is in it, or too much. */
  build(ids: TextIds): StructElement | null {
    this.keep(ids);
    if (!this.kept.has(this.root) || this.kept.size > MAX_ELEMENTS) {
      return null;
    }
    const top: StructElement = { role: null, children: [] };
    const placed = this.place(top, ids);
    removeEmptyRoles(placed);
    return top;
  }

  /** pdf.js gives the whole of a table, or of a list, on each page that it crosses. */
  private keep({ isMarked, hasText }: TextIds): void {
    const marked = new Set<FileElement>();
    const sets = [this.withText, marked, this.kept];
    // From the inside out.
    for (const { element, parent } of [...this.elements].reverse()) {
      const own = element.children.filter(isLeaf).filter((leaf) => this.isPiece(leaf));
      if (own.some(({ id }) => hasText(id))) {
        this.withText.add(element);
      }
      if (own.some(({ id }) => isMarked(id))) {
        marked.add(element);
      }
      const isPicture = marked.has(element) && descriptionOf(element) !== '';
      if (this.withText.has(element) || isPicture || this.linkOf(element)) {
        this.kept.add(element);
      }
      if (parent) {
        sets.filter((set) => set.has(element)).forEach((set) => set.add(parent));
      }
    }
    // Without its empty cells, the others of a row would be in the wrong column.
    for (const { element, parent } of this.elements) {
      if (parent?.role === 'TR' && CELLS.has(element.role) && this.kept.has(parent)) {
        this.kept.add(element);
      }
    }
  }

  /** Puts in `top` what is kept, in the order of the document. Returns the elements with their places. */
  private place(top: StructElement, { hasText }: TextIds): Placed[] {
    const placed: Placed[] = [];
    const waiting: Waiting[] = [{ child: this.root, target: top, around: null }];
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const { child, target, around } = next;
      if (!isElement(child)) {
        if (this.isPiece(child) && hasText(child.id)) {
          addPiece(target, child.id);
        }
        continue;
      }
      if (!this.kept.has(child)) {
        continue;
      }
      const element = this.elementOf(child, around);
      let place = around;
      if (element) {
        target.children.push(element);
      }
      if (element?.role) {
        place = { element, file: child, around };
        placed.push(place);
      }
      // The description of a picture is all that there is to read in it.
      if (element?.role !== 'img') {
        const inner = child.children.map((one) => ({
          child: one,
          target: element ?? target,
          around: place,
        }));
        // One at a time: a call with a very long list of arguments fails.
        inner.reverse().forEach((one) => waiting.push(one));
      }
    }
    return placed;
  }

  /** What an element becomes, or `null` when its children take its place. */
  private elementOf(element: FileElement, around: Placed | null): StructElement | null {
    const lang = languageOf(element.lang) || undefined;
    const link = this.linkOf(element);
    if (link) {
      return { role: null, lang, link, children: [] };
    }
    const label = descriptionOf(element);
    if (label) {
      return this.withText.has(element)
        ? { role: 'figure', lang, children: [{ role: 'img', label, children: [] }] }
        : { role: 'img', label, lang, children: [] };
    }
    const known = ROLES.get(element.role);
    const places = known && INSIDE.get(known.role);
    if (!known || (places && !places.some((role) => role === around?.element.role))) {
      return lang ? { role: null, lang, children: [] } : null;
    }
    if (!CELLS.has(element.role)) {
      return { ...known, lang, children: [] };
    }
    return {
      role: element.role === 'TH' ? headerOf(element, around) : known.role,
      lang,
      rowSpan: spanOf(element.rowSpan),
      colSpan: spanOf(element.colSpan),
      children: [],
    };
  }

  private isPiece({ type, id }: FileLeaf): boolean {
    return type === 'content' && this.isClaimed(id);
  }

  /** The annotation of a link that has one, and no more. */
  private linkOf(element: FileElement): string | undefined {
    if (element.role !== 'Link') {
      return undefined;
    }
    const own = element.children.filter(isLeaf).filter(({ type }) => type === 'annotation');
    const id = own.length === 1 && this.isClaimed(own[0].id) ? own[0].id : '';
    return id.startsWith(ANNOTATION) ? id.slice(ANNOTATION.length) : undefined;
  }
}
