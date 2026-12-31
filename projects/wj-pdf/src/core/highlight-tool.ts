import { quadsIn, type Quad } from './highlight-quads';
import { isName, MAX_TEXT } from './note-check';
import type { ToolOptions } from './note-tools';
import type { WjPdfHighlight, WjPdfNewNote } from './note-types';
import { MAX_KEPT, rangeOf, TEXT_CLASS, textIn } from './selected-pages';
import { DRAGGING_CLASS, isOnFrame, isOnNoteBar, SELECTING_CLASS } from './selection';

/** The words of one page to highlight. */
interface PagePart {
  readonly page: number;
  readonly text: string;
  readonly quads: number[][];
}

/**
 * The pages, from 0, that the range goes over. `null` when some may have left the DOM: the browser moves
 * the end of a selection out of what is taken away, and it would look like a shorter one.
 */
function pagesIn(range: Range, { scroller, hosts, pageCount }: ToolOptions): number[] | null {
  const indexes = [...hosts].filter(([host]) => range.intersectsNode(host)).map(([, at]) => at);
  if (!indexes.length || indexes.length >= MAX_KEPT) {
    return indexes.length ? null : [];
  }
  // One that goes out of the viewer, or is of all of it, is also over the pages that are not here.
  const isIn = (node: Node) => node !== scroller && scroller.contains(node);
  const first = isIn(range.startContainer) ? Math.min(...indexes) : 0;
  const end = isIn(range.endContainer) ? Math.max(...indexes) + 1 : pageCount();
  return Array.from({ length: end - first }, (_, position) => first + position);
}

/** `null` when the page is not ready. */
function partOf(index: number, range: Range, options: ToolOptions): PagePart | null {
  const host = [...options.hosts].find(([, at]) => at === index)?.[0];
  const layer = host?.querySelector(`.${TEXT_CLASS}`);
  const turn = options.turnOf(index);
  if (!host || !layer || turn === null) {
    return null;
  }
  const page = index + 1;
  const text = textIn(layer, range).trim();
  const box = host.getBoundingClientRect();
  const placed = (quad: Quad) =>
    quad.flatMap((corner) => {
      const place = options.placeOn(index, box, corner);
      return place ? [place.x, place.y] : [];
    });
  const lines = quadsIn(layer, range, turn, box.width / host.offsetWidth);
  return { page, text, quads: text ? lines.map((quad) => placed(quad)) : [] };
}

/** All the pages in one step of the undo, or none, in the place of the notes with the `old` names. */
function write(
  parts: readonly PagePart[],
  old: readonly string[],
  { notes }: ToolOptions,
): readonly string[] | null {
  const author = notes.author() ?? '';
  const given = parts.map(({ page, quads, text }): WjPdfNewNote<WjPdfHighlight> => ({
    kind: 'highlight',
    page,
    quads,
    text: text.slice(0, MAX_TEXT),
    ...(isName(author) && { author }),
  }));
  let written: readonly string[] | null = null;
  notes.edit(() => {
    written = notes.addAll(given);
    const current = notes.currentLayer();
    if (written && current !== null) {
      // The reader must see what they write.
      notes.changeLayer(current, { visible: true });
      old.forEach((id) => notes.remove(id));
    }
  });
  return written;
}

/** Highlights what is selected now, and then what the reader selects with the pointer. */
export function startHighlight(options: ToolOptions): () => void {
  const { scroller, notes } = options;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The tool can arrive during a drag, which goes on.
  let isDown = [DRAGGING_CLASS, SELECTING_CLASS].some((name) => scroller.classList.contains(name));
  /** Whether this press has selected something: what was selected before it is not for the tool. */
  let isNew = isDown;
  /** How many times the reader has clicked in the same place. */
  let clicks = 0;
  /** What the click before has written: the third one selects the line of the word. */
  let ofClick: readonly string[] = [];

  const highlight = () => {
    const old = clicks > 2 ? ofClick : [];
    ofClick = [];
    const selection = document.getSelection();
    const range = rangeOf(selection);
    if (!selection || !range || range.collapsed) {
      return;
    }
    const pages = pagesIn(range, options);
    const parts = pages?.map((index) => partOf(index, range, options)) ?? [null];
    const good = parts.filter((part) => part !== null);
    const isReady = good.length === parts.length;
    if (isReady && !good.some(({ text }) => text)) {
      return;
    }
    const seen = good.filter(({ quads }) => quads.length);
    const written = isReady && seen.length ? write(seen, old, options) : null;
    ofClick = clicks > 1 && written ? written : [];
    // The caret stays there, for the keys and for a click with `Shift`.
    if (written) selection.collapseToEnd();
    notes.say(written ? 'highlighted' : 'notHighlighted');
  };

  const down = (event: MouseEvent) => {
    // In a shadow root, the `target` is only its host.
    const [target] = event.composedPath();
    isDown =
      event.button === 0 &&
      target instanceof Node &&
      scroller.contains(target) &&
      !isOnFrame(target) &&
      !isOnNoteBar(target);
    isNew = false;
    clicks = event.detail;
  };
  const up = () => {
    if (isDown) {
      isDown = false;
      clearTimeout(timer);
      // After the click: it would select the new note, and one on an old selection ends that.
      timer = setTimeout(() => {
        if (isNew) highlight();
      });
    }
  };

  // Before the app, which may stop them.
  const first = { capture: true, signal: stop.signal };
  document.addEventListener('mousedown', down, first);
  document.addEventListener('mouseup', up, first);
  document.addEventListener('selectionchange', () => (isNew = true), { signal: stop.signal });
  if (!isDown) highlight();
  return () => {
    clearTimeout(timer);
    stop.abort();
  };
}
