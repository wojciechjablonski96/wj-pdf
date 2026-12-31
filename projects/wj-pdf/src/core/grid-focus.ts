import { scrollInto } from './scroll-into';

/** Where something is in a grid: its row among those with a button, and how many buttons are before it. */
interface Place {
  readonly row: number;
  readonly item: number;
}

const FIELDS = 'input, textarea';
/** What the keys are from right to left. */
const MIRRORED: Readonly<Partial<Record<string, string>>> = {
  ArrowLeft: 'ArrowRight',
  ArrowRight: 'ArrowLeft',
};

/**
 * The keys and the focus in the grids of a panel: `Tab` stops once in each, and the arrows go from a
 * button to another. When what has the focus leaves the DOM, or is moved in it, what takes its place has
 * the focus. The buttons have `tabindex="-1"` from the start.
 */
export class GridFocus {
  /** The one with `tabindex="0"` in each grid. */
  private readonly stops = new WeakMap<Element, HTMLElement>();
  /** Where it was the last time that it was there. */
  private readonly places = new WeakMap<Element, Place>();
  /** What has the focus, and its grid. */
  private focused: { readonly element: HTMLElement; readonly grid: Element } | null = null;
  /** The last grid that had it. */
  private last: Element | null = null;
  private readonly stop = new AbortController();

  constructor(private readonly panel: HTMLElement) {
    const { signal } = this.stop;
    panel.addEventListener('focusin', (event) => this.received(event.target), { signal });
    panel.addEventListener('focusout', () => this.lost(), { signal });
    panel.addEventListener('keydown', (event) => this.press(event), { signal });
  }

  /** The rows may have changed. */
  check(): void {
    for (const grid of this.panel.querySelectorAll('[role="grid"]')) {
      const stop = this.stops.get(grid);
      if (stop && grid.contains(stop)) {
        this.places.set(grid, placeOf(grid, stop));
      } else {
        this.setStop(grid, itemAt(grid, this.places.get(grid) ?? { row: 0, item: 0 }));
      }
    }
    const { focused } = this;
    if (focused && isNowhere()) {
      const { element, grid } = focused;
      // One that is moved to another place loses it too.
      const next = element.isConnected ? element : this.stops.get(grid);
      if (next?.isConnected) next.focus({ preventScroll: true });
    }
  }

  /** Gives the focus to where it was the last time, if there is still something there. */
  take(): boolean {
    const stop = this.last?.isConnected ? this.stops.get(this.last) : undefined;
    stop?.focus({ preventScroll: true });
    return !!stop;
  }

  destroy(): void {
    this.stop.abort();
    this.focused = null;
  }

  private received(target: EventTarget | null): void {
    const element = (target as Element).closest<HTMLElement>(`button, ${FIELDS}`);
    const grid = element?.closest('[role="grid"]');
    this.focused = element && grid ? { element, grid } : null;
    if (element && grid) {
      this.last = grid;
      this.setStop(grid, element);
    }
  }

  /** Some browsers say it also of what is being removed, while it is still in the DOM: so a moment later. */
  private lost(): void {
    const { focused } = this;
    queueMicrotask(() => {
      const { activeElement } = this.panel.getRootNode() as Document | ShadowRoot;
      // Still there, so the reader took the focus away.
      if (focused?.element.isConnected && this.focused === focused) {
        this.focused = activeElement === focused.element ? focused : null;
      }
    });
  }

  private press(event: KeyboardEvent): void {
    const target = event.target as Element;
    const grid = target.closest('[role="grid"]');
    const isOther = event.altKey || event.metaKey || event.shiftKey || event.defaultPrevented;
    if (!grid || isOther || target.closest(FIELDS)) {
      return;
    }
    const isMirrored = getComputedStyle(grid).direction === 'rtl';
    const key = (isMirrored && MIRRORED[event.key]) || event.key;
    const to = placeAfter(key, event.ctrlKey, placeOf(grid, target), rowsOf(grid));
    if (to) {
      // Or the panel would scroll.
      event.preventDefault();
      const item = itemAt(grid, to);
      item?.focus({ preventScroll: true });
      const row = item?.closest('[role="row"]');
      if (row) scrollInto(this.panel, row.getBoundingClientRect());
    }
  }

  private setStop(grid: Element, item: HTMLElement | null): void {
    const before = this.stops.get(grid);
    if (before && before !== item) {
      before.tabIndex = -1;
    }
    if (item) {
      item.tabIndex = 0;
      this.stops.set(grid, item);
      this.places.set(grid, placeOf(grid, item));
    }
  }
}

function placeAfter(
  key: string,
  ctrlKey: boolean,
  { row, item }: Place,
  rows: readonly Element[],
): Place | null {
  const last = itemsOf(rows[row]).length - 1;
  // The item may be further than those of a shorter row: then it is the last of them.
  if (ctrlKey) {
    if (key === 'Home') return { row: 0, item: 0 };
    return key === 'End' ? { row: rows.length - 1, item: Infinity } : null;
  }
  switch (key) {
    case 'ArrowUp':
      return { row: Math.max(row - 1, 0), item };
    case 'ArrowDown':
      return { row: Math.min(row + 1, rows.length - 1), item };
    case 'ArrowLeft':
      return { row, item: Math.max(item - 1, 0) };
    case 'ArrowRight':
      return { row, item: Math.min(item + 1, last) };
    case 'Home':
      return { row, item: 0 };
    case 'End':
      return { row, item: last };
    default:
      return null;
  }
}

function itemsOf(row: Element | undefined): readonly HTMLElement[] {
  return row ? [...row.querySelectorAll('button')] : [];
}

/** Not the headings. */
function rowsOf(grid: Element): readonly Element[] {
  return [...grid.querySelectorAll('[role="row"]')].filter((row) => row.querySelector('button'));
}

/** Of a button, or of a field that is between them. */
function placeOf(grid: Element, element: Element): Place {
  const isBefore = (item: Element) =>
    (item.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const row = rowsOf(grid).findIndex((one) => one.contains(element));
  return { row: Math.max(row, 0), item: itemsOf(rowsOf(grid)[row]).filter(isBefore).length };
}

/** The nearest one, when the grid has become smaller. */
function itemAt(grid: Element, { row, item }: Place): HTMLElement | null {
  const rows = rowsOf(grid);
  const items = itemsOf(rows[Math.min(row, rows.length - 1)]);
  return items[Math.min(item, items.length - 1)] ?? null;
}

function isNowhere(): boolean {
  const { activeElement, body } = document;
  return !activeElement || activeElement === body;
}
