/** Where a row is, in the coordinates of the browser window. */
export type RowBox = Pick<DOMRectReadOnly, 'top' | 'bottom'>;

/**
 * Scrolls a list only as much as needed to show the whole row, or its top when it is higher than the
 * list. At once, whatever the app asks for its scrolls: what comes next reads where the list is.
 * `scrollIntoView()` would scroll the page of the app too.
 */
export function scrollInto(list: HTMLElement, row: RowBox): void {
  const start = list.getBoundingClientRect().top + list.clientTop;
  const above = row.top - start;
  const below = row.bottom - start - list.clientHeight;
  if (above < 0) {
    list.scrollBy({ top: above, behavior: 'instant' });
  } else if (below > 0) {
    list.scrollBy({ top: Math.min(below, above), behavior: 'instant' });
  }
}
