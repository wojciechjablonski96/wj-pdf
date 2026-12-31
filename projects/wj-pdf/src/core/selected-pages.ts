import type { PageRange } from './layout';

/** The most pages that a selection keeps, from the one where the reader began (D10). */
export const MAX_KEPT = 50;
export const NO_PAGES: PageRange = { first: 0, end: 0 };
export const TEXT_CLASS = 'wj-pdf-text';

/** The mounted pages: the element of each one, and its index. */
export type PageHosts = ReadonlyMap<HTMLElement, number>;

export interface SelectedText {
  readonly text: string;
  /** How many of the selected pages have no text yet, or one that cannot be read. */
  readonly missing: number;
}

/** From the start of the first range to the end of the last: Firefox can have several. */
export function rangeOf(selection: Selection | null): Range | null {
  if (!selection?.rangeCount) {
    return null;
  }
  const range = selection.getRangeAt(0).cloneRange();
  const last = selection.getRangeAt(selection.rangeCount - 1);
  range.setEnd(last.endContainer, last.endOffset);
  return range;
}

/** Whether the reader went from the end to the start. */
function isBackward({ anchorNode, anchorOffset, focusNode, focusOffset }: Selection): boolean {
  if (!anchorNode || !focusNode) {
    return false;
  }
  const anchor = document.createRange();
  // Of a new range this moves the end too.
  anchor.setStart(anchorNode, anchorOffset);
  return anchor.comparePoint(focusNode, focusOffset) < 0;
}

function isInText(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return !!element?.closest(`.${TEXT_CLASS}`);
}

/**
 * The pages that must stay mounted for the selection. An end that is in no page, such as one outside
 * the viewer or one whose page has left the DOM, counts as the last mounted page on that side.
 */
export function pagesToKeep(selection: Selection | null, hosts: PageHosts): PageRange {
  const range = rangeOf(selection);
  if (!selection || !range || (range.collapsed && !isInText(range.startContainer))) {
    return NO_PAGES;
  }
  const touched = [...hosts].filter(([host]) => range.intersectsNode(host));
  if (!touched.length) {
    return NO_PAGES;
  }
  const indexes = touched.map(([, index]) => index);
  const first = Math.min(...indexes);
  const end = Math.max(...indexes) + 1;
  return isBackward(selection)
    ? { first: Math.max(first, end - MAX_KEPT), end }
    : { first, end: Math.min(end, first + MAX_KEPT) };
}

/** The part of a text layer that is in the range, with a new line where pdf.js has one. */
export function textIn(layer: Element, range: Range): string {
  const nodes = document.createTreeWalker(layer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let text = '';
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    if (!range.intersectsNode(node)) {
      continue;
    }
    if (node instanceof Text) {
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      text += node.data.slice(start, end);
    } else if (node.nodeName === 'BR') {
      text += '\n';
    }
  }
  return text.replaceAll('\0', '');
}

/** The texts of the pages, with a new line between two of them. */
export function joinPages(texts: readonly string[]): string {
  return texts
    .filter(Boolean)
    .map((text, index, all) => (index && !all[index - 1].endsWith('\n') ? `\n${text}` : text))
    .join('');
}

/** The selected text of the pages, with a new line between two of them. */
export function selectedText(
  selection: Selection | null,
  hosts: PageHosts,
  { first, end } = pagesToKeep(selection, hosts),
): SelectedText {
  const range = rangeOf(selection);
  if (!range || range.collapsed) {
    return { text: '', missing: 0 };
  }
  const layers = new Map(
    [...hosts].map(([host, index]) => [index, host.querySelector(`.${TEXT_CLASS}`)]),
  );
  const texts: string[] = [];
  let missing = 0;
  for (let index = first; index < end; index++) {
    const layer = layers.get(index);
    if (!layer) {
      missing++;
      continue;
    }
    texts.push(textIn(layer, range));
  }
  return { text: joinPages(texts), missing };
}
