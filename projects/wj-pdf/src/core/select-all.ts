import { rangeOf } from './selected-pages';

/**
 * Selects the whole document: from the start to the end of the scroller, and nothing of the app. The
 * pages that come later are born selected.
 */
export function selectAll(scroller: HTMLElement): void {
  document.getSelection()?.setBaseAndExtent(scroller, 0, scroller, scroller.childNodes.length);
}

/** Whether the selection is that of `selectAll`, and the reader has not changed it. */
export function isAllSelected(selection: Selection | null, scroller: HTMLElement): boolean {
  const range = rangeOf(selection);
  return (
    range?.startContainer === scroller &&
    range.endContainer === scroller &&
    range.startOffset === 0 &&
    range.endOffset === scroller.childNodes.length
  );
}

/** The key of the letter A, also where the keyboard has other letters there. */
function isKeyA({ key, code }: KeyboardEvent): boolean {
  return key.toLowerCase() === 'a' || (code === 'KeyA' && key > '\x7f');
}

/** Whether the key writes there, or selects what is written. */
function isField(target: EventTarget | undefined): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, select, textarea'))
  );
}

/** `Ctrl+A`, or `Cmd+A`, with the focus in the viewer. */
export function isSelectAllKey(event: KeyboardEvent): boolean {
  const { ctrlKey, metaKey, altKey, shiftKey, defaultPrevented } = event;
  return (
    (ctrlKey || metaKey) &&
    !(altKey || shiftKey || defaultPrevented) &&
    isKeyA(event) &&
    // In a shadow root of the app, the `target` is only its host.
    !isField(event.composedPath()[0])
  );
}
