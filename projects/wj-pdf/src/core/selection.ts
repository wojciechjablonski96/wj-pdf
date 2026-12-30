import type { PageRange } from './layout';
import { LINKS_CLASS } from './links';
import { pagesToKeep, selectedText, TEXT_CLASS, type PageHosts } from './selected-pages';

/** On the scroller during a drag: the browser finds only the text to select, and never a blank. */
export const SELECTING_CLASS = 'wj-pdf-selecting';

/** On the scroller from a press that is not on a link: the links let the pointer find the text. */
export const DRAGGING_CLASS = 'wj-pdf-dragging';

export interface SelectionOptions {
  readonly hosts: PageHosts;
  /** The pages that must stay mounted, at each change of the selection. */
  readonly changed: (pages: PageRange) => void;
  /** A copy was made without the text of this many pages. */
  readonly missing: (count: number) => void;
}

function isOnText(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`.${TEXT_CLASS} > span`);
}

function isOnLink(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`.${LINKS_CLASS}`);
}

/**
 * Without the class, the browser selects up to the end of the page over each blank, and back at the
 * next line: the selection flashes.
 */
function followDrag(scroller: HTMLElement, signal: AbortSignal): void {
  let isDown = false;
  let isOverText = false;

  const end = () => {
    isDown = false;
    isOverText = false;
    scroller.classList.remove(SELECTING_CLASS, DRAGGING_CLASS);
  };
  // A drag that starts from a blank needs one to select from, until it has some text.
  const update = () => {
    if (isDown && isOverText && !document.getSelection()?.isCollapsed) {
      scroller.classList.add(SELECTING_CLASS);
    }
  };
  const start = (event: PointerEvent) => {
    const { button, isPrimary } = event;
    // In a shadow root, the `target` is only its host.
    const [target] = event.composedPath();
    // A menu can swallow the end of the last one.
    end();
    isDown = isPrimary && button === 0 && target instanceof Node && scroller.contains(target);
    // Not on a link: the browser would find no link to click at the end.
    if (isDown && !isOnLink(target)) {
      scroller.classList.add(DRAGGING_CLASS);
    }
    if (isDown && isOnText(target)) {
      scroller.classList.add(SELECTING_CLASS);
    }
  };
  const over = ({ target }: PointerEvent) => {
    isOverText = isOnText(target);
    update();
  };

  // Before the app, which may stop them.
  const first = { capture: true, signal };
  document.addEventListener('pointerdown', start, first);
  document.addEventListener('pointerup', end, first);
  document.addEventListener('pointercancel', end, first);
  document.addEventListener('selectionchange', update, { signal });
  scroller.addEventListener('pointerover', over, { signal });
  window.addEventListener('blur', end, { signal });
  signal.addEventListener('abort', end);
}

/** Follows the selection of the browser in a viewer, and writes the copied text. Returns what stops it. */
export function followSelection(scroller: HTMLElement, options: SelectionOptions): () => void {
  const { hosts, changed, missing } = options;
  const stop = new AbortController();
  const { signal } = stop;

  const copied = (event: ClipboardEvent) => {
    const selection = document.getSelection();
    const isInside =
      !!selection &&
      scroller.contains(selection.anchorNode) &&
      scroller.contains(selection.focusNode);
    if (event.defaultPrevented || !event.clipboardData || !isInside) {
      return;
    }
    const copy = selectedText(selection, hosts);
    // An empty copy would clear the clipboard.
    if (copy.text) {
      event.clipboardData.setData('text/plain', copy.text);
      event.preventDefault();
      if (copy.missing) {
        missing(copy.missing);
      }
    }
  };

  scroller.addEventListener('copy', copied, { signal });
  document.addEventListener(
    'selectionchange',
    () => changed(pagesToKeep(document.getSelection(), hosts)),
    { signal },
  );
  followDrag(scroller, signal);
  return () => stop.abort();
}

/** Removes the selection of the browser if it has an end in the viewer. */
export function dropSelection(scroller: HTMLElement): void {
  const selection = document.getSelection();
  if (
    selection &&
    (scroller.contains(selection.anchorNode) || scroller.contains(selection.focusNode))
  ) {
    selection.removeAllRanges();
  }
}
