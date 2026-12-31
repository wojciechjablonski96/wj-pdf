import { LINKS_CLASS } from './links';
import type { PageHosts } from './selected-pages';

/** The frame of the selected note, which is over the links of its page, and after them. */
export const FRAME_CLASS = 'wj-pdf-note-frame';

/** The bar of the selected note, over its page. */
export const NOTE_BAR_CLASS = 'wj-pdf-note-bar';

/** The field of a text that the reader writes on a page. */
export const NOTE_FIELD_CLASS = 'wj-pdf-note-field';

/** In milliseconds: longer than a browser takes to move the focus after the key. */
const MOVED = 100;

/**
 * From the scroller, a page or the selected note, `Tab` goes to the first link that is in the window or after it: the
 * links before it are out of the order for that one key. From a link the browser decides (D15). Returns what
 * stops it. `isRow` tells whether the pages follow each other to the right.
 */
export function followTab(
  scroller: HTMLElement,
  hosts: PageHosts,
  isRow: () => boolean = () => false,
): () => void {
  let restore: () => void = () => undefined;

  const skipBefore = () => {
    const window = scroller.getBoundingClientRect();
    const isBefore = isRow() ? isBeforeInRow : isAbove;
    const skipped = [...scroller.querySelectorAll<HTMLElement>(`.${LINKS_CLASS} > a`)].filter(
      (link) => isBefore(link, window),
    );
    skipped.forEach((link) => (link.tabIndex = -1));
    const moved = new AbortController();
    restore = () => {
      restore = () => undefined;
      moved.abort();
      clearTimeout(timer);
      skipped.forEach((link) => link.removeAttribute('tabindex'));
    };
    const timer = setTimeout(() => restore(), MOVED);
    scroller.addEventListener('focusout', () => restore(), { signal: moved.signal });
  };

  const pressed = (event: KeyboardEvent) => {
    const { target } = event;
    const isPage =
      target instanceof HTMLElement &&
      (hosts.has(target) || target.classList.contains(FRAME_CLASS));
    if (!isPlainTab(event) || (target !== scroller && !isPage)) {
      return;
    }
    restore();
    if (isPage) {
      // The reader may have scrolled back: the links before this page can be in the window.
      scroller.focus({ preventScroll: true });
    }
    skipBefore();
  };

  scroller.addEventListener('keydown', pressed);
  return () => {
    scroller.removeEventListener('keydown', pressed);
    restore();
  };
}

function isAbove(link: HTMLElement, window: DOMRect): boolean {
  return link.getBoundingClientRect().bottom <= window.top;
}

/** Those of the pages at the right of the window come after it, also when they are higher. */
function isBeforeInRow(link: HTMLElement, window: DOMRect): boolean {
  const { left, right } = link.getBoundingClientRect();
  return right <= window.left || (left < window.right && isAbove(link, window));
}

/** `Tab` that nobody has taken, or with `Shift` when it goes back. With Alt too: Safari on a Mac wants it to reach the links. */
export function isPlainTab(event: KeyboardEvent, isBack = false): boolean {
  const { key, shiftKey, ctrlKey, metaKey, defaultPrevented } = event;
  return key === 'Tab' && shiftKey === isBack && !(ctrlKey || metaKey || defaultPrevented);
}
