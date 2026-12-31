import { columnLayout, documentLength, bandLayout, type Layout, type Size } from './layout';
import { Place } from './place';
import { computed, signal, type Signal } from './signals';

const PORTRAIT: Size = { width: 600, height: 800 };
const LANDSCAPE: Size = { width: 800, height: 600 };
/** The space above each page. */
const SPACE = 16;
/** From a portrait page to the next one, at a scale of 1. */
const STEP = 800 + SPACE;

function pages(count: number, ...sizes: Size[]): Size[] {
  return Array.from({ length: count }, (_, index) => sizes[index % sizes.length] ?? PORTRAIT);
}

/**
 * A viewer and its browser, which rounds and limits the scroll position, and sends the scroll event
 * only after the running code has ended.
 */
class Reader {
  readonly sizes = signal<readonly Size[]>([]);
  readonly scale = signal(1);
  readonly height = signal(700);
  /** The first page of each band. Without it, each page has its own. */
  readonly firsts = signal<readonly number[] | null>(null);
  /** Whether only the band of the current page is seen. */
  readonly isOneBand = signal(false);
  readonly layout: Signal<Layout> = computed(() => {
    const firsts = this.firsts();
    const only = this.isOneBand() ? this.band() : null;
    return firsts
      ? bandLayout(this.sizes(), this.scale(), firsts, 0, only)
      : columnLayout(this.sizes(), this.scale());
  });
  readonly place: Place = new Place(this.layout, this.height, signal(900));
  private readonly band = computed(() => {
    const index = this.place.index();
    return (this.firsts() ?? []).filter((first) => first <= index).length - 1;
  });
  scrollTop = 0;
  /** Heights in the DOM: they change with `render`. */
  private contentHeight = 0;

  constructor(sizes: readonly Size[] = []) {
    this.sizes.set(sizes);
    this.render();
  }

  /** What a component does after each render. */
  render(): void {
    this.contentHeight = Math.round(documentLength(this.layout()));
    const before = this.scrollTop;
    this.moveTo(before);
    this.moveTo(this.place.restore({ top: this.scrollTop, left: 0 }).top);
    this.sendScroll(before);
  }

  scrollTo(top: number): void {
    const before = this.scrollTop;
    this.moveTo(top);
    this.sendScroll(before);
  }

  /** The reader scrolls, and the event is still on its way. */
  scrollUnseen(top: number): void {
    this.moveTo(top);
  }

  goTo(page: number, position?: number): void {
    this.place.goTo(page, position);
    this.render();
  }

  zoom(scale: number): void {
    this.scale.set(scale);
    this.render();
  }

  resize(height: number): void {
    this.height.set(height);
    this.render();
  }

  /** An element that is not displayed has no height, and its scroll position is 0. */
  hide(): void {
    this.height.set(0);
    this.scrollTop = 0;
    this.place.scrolled({ top: 0, left: 0 });
    this.place.restore({ top: 0, left: 0 });
  }

  /** The part of a page that was asked for: the window begins with the space above it. */
  partOf(page: number): number {
    const top = this.layout().starts[page - 1];
    return (this.scrollTop - top) / (this.layout().starts[page] - top - SPACE);
  }

  get end(): number {
    return Math.max(0, this.contentHeight - this.height());
  }

  private moveTo(top: number): void {
    this.scrollTop = Math.min(this.end, Math.max(0, Math.round(top)));
  }

  private sendScroll(before: number): void {
    if (this.scrollTop !== before) {
      this.place.scrolled({ top: this.scrollTop, left: 0 });
    }
  }
}

describe('Place', () => {
  it('starts from page 1, with or without pages', () => {
    for (const count of [0, 1, 2000]) {
      const reader = new Reader(pages(count));
      expect(reader.place.page()).toBe(1);
      expect(reader.scrollTop).toBe(0);
    }
  });

  it('follows the reader through 2,000 pages', () => {
    const reader = new Reader(pages(2000, PORTRAIT, LANDSCAPE));
    for (const page of [2, 3, 1000, 1999]) {
      reader.scrollTo(reader.layout().starts[page - 1] + 3);
      expect(reader.place.page()).toBe(page);
    }
  });

  it('does not move the reader, wherever they stop', () => {
    const reader = new Reader(pages(10, PORTRAIT, LANDSCAPE));
    reader.zoom(1.37);
    for (let top = 0; top <= reader.end; top += 7) {
      reader.scrollTo(top);
      reader.render();
      expect(reader.scrollTop).toBe(top);
    }
  });

  it('follows a slow scroll', () => {
    const reader = new Reader(pages(3));
    for (let top = 1; top <= 900; top++) {
      reader.scrollTo(top);
    }
    expect(reader.place.page()).toBe(2);
    expect(reader.scrollTop).toBe(900);
  });

  it('keeps page and part through zooms', () => {
    const reader = new Reader(pages(500, PORTRAIT, LANDSCAPE));
    reader.goTo(41, 0.4);
    for (const scale of [0.1, 3, 0.73, 10, 1]) {
      reader.zoom(scale);
      expect(reader.place.page()).toBe(41);
      expect(Math.abs(reader.partOf(41) - 0.4) * 800 * scale).toBeLessThan(2.5);
    }
  });

  it.each([
    ['at the end of the page before', -1, 7, -10],
    ['at the start of the space above the page', 0, 8, 0],
    ['in the space above the page', 5, 8, 5],
    ['at the start of the page', SPACE, 8, SPACE],
    ['in the page', SPACE + 80, 8, SPACE + 800],
  ])('keeps the place at a zoom, %s', (_, from, page, to) => {
    const reader = new Reader(pages(50));
    reader.scrollTo(reader.layout().starts[7] + from);
    expect(reader.place.page()).toBe(page);
    reader.zoom(10);
    expect(reader.place.page()).toBe(page);
    expect(reader.scrollTop - reader.layout().starts[7]).toBeCloseTo(to, 0);
  });

  it('keeps the page through resizes', () => {
    const reader = new Reader(pages(50));
    reader.goTo(50);
    for (const height of [2000, 300, 40_000, 700]) {
      reader.resize(height);
      expect(reader.place.page()).toBe(50);
    }
  });

  it('is not moved by a late size of a page above', () => {
    const reader = new Reader(pages(50));
    reader.goTo(41, 0.5);
    reader.sizes.update((sizes) => sizes.map((size, index) => (index === 3 ? LANDSCAPE : size)));
    reader.render();
    expect(reader.place.page()).toBe(41);
    expect(reader.partOf(41)).toBeCloseTo(0.5, 2);
  });

  it('reads a scroll in the layout that is in the DOM, not in the newest one', () => {
    const reader = new Reader(pages(50));
    reader.goTo(20);
    reader.scale.set(2);
    // The reader scrolls before the render: page 21 starts here in the old layout.
    reader.scrollTo(20 * STEP + 3);
    expect(reader.place.page()).toBe(21);
    reader.render();
    expect(reader.place.page()).toBe(21);
  });

  it('stays in the layout that is in the DOM, when a scroll that it finds there changes it', () => {
    const sizes = pages(9, PORTRAIT, LANDSCAPE);
    const height = signal(700);
    /** Each page is shown whole, so the page of the reader decides the layout. */
    const layout: Signal<Layout> = computed(() =>
      columnLayout(sizes, 600 / sizes[place.index()].height),
    );
    const place: Place = new Place(layout, height, signal(900));
    const restore = (top: number) => place.restore({ top, left: 0 }).top;
    restore(0);
    const old = layout();
    // The start of page 4, with the event still on its way.
    expect(restore(old.starts[3])).toBe(old.starts[3]);
    expect(layout()).not.toBe(old);
    expect(place.isRendered()).toBe(false);
    // After the render.
    expect(restore(old.starts[3])).toBe(layout().starts[3]);
  });

  it('is not moved when the browser limits the scroll before the resize is rendered', () => {
    const reader = new Reader(pages(5, LANDSCAPE));
    reader.goTo(5);
    reader.height.set(1500);
    reader.place.scrolled({ top: reader.end, left: 0 });
    expect(reader.place.page()).toBe(5);
  });

  describe('goTo', () => {
    it('goes to a page', () => {
      const reader = new Reader(pages(500));
      reader.goTo(400);
      expect(reader.place.page()).toBe(400);
      expect(reader.scrollTop).toBe(399 * STEP);
    });

    it('goes to a position in the current page', () => {
      const reader = new Reader(pages(10));
      reader.goTo(4);
      reader.goTo(4, 0.5);
      expect(reader.place.page()).toBe(4);
      expect(reader.scrollTop).toBe(3 * STEP + 400);
    });

    it('reports the last page, also when it is shorter than the window', () => {
      const reader = new Reader(pages(40, LANDSCAPE));
      reader.goTo(40);
      expect(reader.scrollTop).toBe(reader.end);
      expect(reader.place.page()).toBe(40);
      reader.goTo(39);
      expect(reader.place.page()).toBe(39);
    });

    it('reports the page when the whole document is in the window', () => {
      const reader = new Reader(pages(3));
      reader.zoom(0.1);
      reader.goTo(3);
      expect(reader.scrollTop).toBe(0);
      expect(reader.place.page()).toBe(3);
    });

    it('brings page and position within range', () => {
      const reader = new Reader(pages(10));
      const goTo = (page: number, position?: number) => {
        reader.goTo(page, position);
        return [reader.place.page(), Math.round(reader.partOf(reader.place.page()) * 100)];
      };
      expect(goTo(0)).toEqual([1, 0]);
      expect(goTo(-3, -1)).toEqual([1, 0]);
      expect(goTo(4.9, 7)).toEqual([4, 100]);
      expect(goTo(NaN, NaN)).toEqual([1, 0]);
      goTo(99);
      expect(reader.place.page()).toBe(10);
    });

    it('keeps a page asked for before the document, then brings it within range', () => {
      const reader = new Reader();
      reader.goTo(41);
      expect(reader.place.page()).toBe(41);
      reader.sizes.set(pages(100));
      reader.render();
      expect(reader.place.page()).toBe(41);
      expect(reader.scrollTop).toBe(40 * STEP);
      reader.sizes.set(pages(12));
      reader.render();
      expect(reader.place.page()).toBe(12);
    });
  });

  describe('at the end of the scroll', () => {
    it('is on the last page, and stays there', () => {
      const reader = new Reader(pages(40, LANDSCAPE));
      reader.scrollTo(reader.end);
      expect(reader.place.page()).toBe(40);
      for (const scale of [0.2, 3, 1]) {
        reader.zoom(scale);
        expect(reader.place.page()).toBe(40);
        expect(reader.scrollTop).toBe(reader.end);
      }
    });

    it('goes back to the page at the top edge when the reader scrolls up', () => {
      const reader = new Reader(pages(40, LANDSCAPE));
      reader.scrollTo(reader.end);
      reader.scrollTo(reader.end - 20);
      expect(reader.place.page()).toBe(39);
    });

    it('ignores a scroll past the two ends', () => {
      const reader = new Reader(pages(40, LANDSCAPE));
      reader.goTo(40);
      reader.place.scrolled({ top: reader.end + 80, left: 0 });
      // Still at the start of page 40, not at its end.
      reader.zoom(3);
      expect(reader.place.page()).toBe(40);
      expect(reader.partOf(40)).toBeCloseTo(0, 2);
      reader.goTo(1);
      reader.place.scrolled({ top: -80, left: 0 });
      expect(reader.place.edge()).toBe(0);
    });
  });
});

describe('Place, when the scroll position and the events do not agree', () => {
  it('keeps a scroll whose event is still on its way at a render', () => {
    const reader = new Reader(pages(50));
    for (const top of [300, 20 * STEP + 3, reader.end, 0]) {
      reader.scrollUnseen(top);
      reader.render();
      expect(reader.scrollTop).toBe(top);
    }
    reader.scrollUnseen(20 * STEP + 3);
    reader.zoom(2);
    expect(reader.place.page()).toBe(21);
  });

  it('follows a slow scroll that it sees only at the renders', () => {
    const reader = new Reader(pages(3));
    for (let top = 1; top <= 900; top++) {
      reader.scrollUnseen(top);
      reader.render();
      expect(reader.scrollTop).toBe(top);
    }
    expect(reader.place.page()).toBe(2);
  });

  it('does not take the end of a smaller content for the end of the document', () => {
    const reader = new Reader(pages(50));
    reader.scrollUnseen(4900);
    // The new content ends at 4,116, which was in page 6.
    reader.zoom(0.1);
    expect(reader.place.page()).toBe(6);
  });

  it('is not moved when a smaller content limits the scroll at a render', () => {
    const reader = new Reader(pages(50));
    reader.goTo(40);
    for (const scale of [0.1, 1]) {
      reader.zoom(scale);
      expect(reader.place.page()).toBe(40);
    }
    expect(reader.scrollTop).toBe(39 * STEP);
  });

  it('keeps the place while the viewer is hidden', () => {
    const reader = new Reader(pages(50));
    reader.goTo(40);
    reader.hide();
    expect(reader.place.page()).toBe(40);
    reader.height.set(700);
    // An event may come before the resize is handled.
    reader.place.scrolled({ top: 0, left: 0 });
    reader.render();
    expect(reader.place.page()).toBe(40);
    expect(reader.scrollTop).toBe(39 * STEP);

    reader.hide();
    reader.place.goTo(20);
    reader.place.restore({ top: 0, left: 0 });
    reader.resize(700);
    expect(reader.scrollTop).toBe(19 * STEP);
    reader.scrollTo(300);
    expect(reader.place.page()).toBe(1);
  });

  it('does not lose a goTo to a scroll that comes before the render', () => {
    const reader = new Reader(pages(100));
    // The second time the anchor is already there: only the scroll position is not.
    for (let time = 0; time < 2; time++) {
      reader.scrollUnseen(300);
      reader.place.goTo(50);
      reader.place.scrolled({ top: 300, left: 0 });
      reader.render();
      expect(reader.place.page()).toBe(50);
      expect(reader.scrollTop).toBe(49 * STEP);
    }
    reader.scrollTo(300);
    expect(reader.place.page()).toBe(1);
  });
});

it('Place knows if the newest layout is in the DOM', () => {
  const reader = new Reader(pages(3));
  expect(reader.place.isRendered()).toBe(true);
  reader.goTo(2);
  expect(reader.place.isRendered()).toBe(true);
  reader.scale.set(2);
  expect(reader.place.isRendered()).toBe(false);
  reader.render();
  expect(reader.place.isRendered()).toBe(true);
});

describe('The position of Place', () => {
  it('is what goTo needs to come back', () => {
    const reader = new Reader(pages(20, PORTRAIT, LANDSCAPE));
    for (const top of [0, 5, SPACE, 300, 5 * STEP + 7, 6000]) {
      reader.scrollTo(top);
      const [page, position] = [reader.place.page(), reader.place.position()];
      reader.scrollTo(top + 3000);
      reader.goTo(page, position);
      expect(Math.abs(reader.scrollTop - top)).toBeLessThanOrEqual(2);
    }
  });

  it('stops at the end of a page, so the space above it can be lost', () => {
    const reader = new Reader(pages(20));
    const top = 2 * STEP - 6;
    reader.scrollTo(top);
    expect(reader.place.position()).toBe(1);
    reader.goTo(2, 1);
    expect(top - reader.scrollTop).toBeGreaterThan(0);
    expect(top - reader.scrollTop).toBeLessThanOrEqual(SPACE);
  });

  it('is 1 at the end of the document, on the last page', () => {
    const reader = new Reader(pages(3, LANDSCAPE));
    reader.scrollTo(reader.end);
    expect(reader.place.page()).toBe(3);
    expect(reader.place.position()).toBe(1);
  });

  it('is the one that was asked for without pages, and 0 for a page without height', () => {
    const reader = new Reader();
    expect(reader.place.position()).toBe(0);
    reader.goTo(4, 0.5);
    expect(reader.place.position()).toBe(0.5);
    const flat = new Reader([{ width: 600, height: 0 }]);
    expect(flat.place.position()).toBe(0);
  });

  it('does not change with the zoom, but for the space above a page', () => {
    const reader = new Reader(pages(20));
    reader.goTo(5, 0.4);
    reader.zoom(3);
    expect(reader.place.position()).toBe(0.4);
  });
});

describe('The marks of Place', () => {
  it('bring back to the same line at another zoom', () => {
    const reader = new Reader(pages(20));
    reader.scrollTo(4 * STEP + SPACE + 200);
    const mark = reader.place.mark();
    reader.goTo(15);
    expect(reader.place.isUnmoved(mark)).toBe(false);
    expect(reader.place.isAt(mark)).toBe(false);
    reader.zoom(2);
    reader.place.returnTo(mark);
    reader.render();
    expect(reader.place.isAt(mark)).toBe(true);
    expect(reader.place.page()).toBe(5);
    expect(reader.scrollTop).toBe(4 * (1600 + SPACE) + SPACE + 400);
    // Who waits for the reader to move sees that they were moved.
    expect(reader.place.isUnmoved(mark)).toBe(false);
  });

  it('are the same place when the window cannot tell them apart', () => {
    const reader = new Reader(pages(1, LANDSCAPE));
    const mark = reader.place.mark();
    reader.goTo(1, 0.5);
    expect(reader.place.isUnmoved(mark)).toBe(false);
    expect(reader.place.isAt(mark)).toBe(true);
  });

  it('do not lose the return to a scroll that comes before the render', () => {
    const reader = new Reader(pages(20));
    const mark = reader.place.mark();
    reader.goTo(9);
    reader.place.returnTo(mark);
    reader.scrollUnseen(300);
    reader.place.scrolled({ top: 300, left: 0 });
    reader.render();
    expect(reader.scrollTop).toBe(0);
  });
});

describe('Place, with pages without height', () => {
  it('has a position on them, and at the end', () => {
    const reader = new Reader(pages(9, PORTRAIT, { width: 600, height: 0 }));
    for (const top of [STEP + 4, reader.end]) {
      reader.scrollTo(top);
      reader.render();
      expect(reader.scrollTop).toBe(top);
      expect(Number.isFinite(reader.place.position())).toBe(true);
    }
  });
});

describe('Place, with one band at a time', () => {
  /** A band for page 1, then one for each two pages. */
  function turning(): Reader {
    const reader = new Reader(pages(9, PORTRAIT, LANDSCAPE));
    reader.isOneBand.set(true);
    reader.firsts.set([0, 1, 3, 5, 7]);
    reader.height.set(300);
    reader.render();
    return reader;
  }

  it('keeps the page at the end of its band, and at the start', () => {
    const reader = turning();
    reader.goTo(4);
    reader.scrollTo(reader.end);
    expect(reader.scrollTop).toBe(STEP + SPACE - 300);
    expect(reader.place.page()).toBe(4);
    reader.scrollTo(0);
    expect(reader.place.page()).toBe(4);
  });

  it('keeps the page also when it is all in the window', () => {
    const reader = turning();
    reader.resize(2000);
    reader.goTo(4);
    reader.scrollTo(0);
    expect(reader.place.page()).toBe(4);
    reader.goTo(9);
    expect([reader.place.page(), reader.scrollTop]).toEqual([9, 0]);
  });

  it('knows when there is nothing more to scroll to', () => {
    const reader = turning();
    const edges = () => [reader.place.isAtEdge(-1), reader.place.isAtEdge(1)];
    reader.goTo(4);
    expect(edges()).toEqual([true, false]);
    reader.scrollTo(100);
    expect(edges()).toEqual([false, false]);
    reader.scrollTo(reader.end);
    expect(edges()).toEqual([false, true]);
    reader.resize(2000);
    expect(edges()).toEqual([true, true]);
  });

  it('knows that also when the last step of an animated scroll is a small one', () => {
    const reader = turning();
    // The browser scrolls to whole pixels, and the end is a little after the last one.
    reader.sizes.set(pages(9, { width: 600, height: 842.04 }));
    reader.goTo(4);
    reader.scrollTo(reader.end - 2);
    reader.scrollTo(reader.end);
    expect(reader.place.isAtEdge(1)).toBe(true);
  });

  it('goes to the end of a band', () => {
    const reader = turning();
    reader.place.goTo(4);
    reader.place.scrollTo(Infinity, 3);
    reader.render();
    expect([reader.place.page(), reader.scrollTop]).toEqual([4, reader.end]);
  });

  it('does not take the same line of another band for the same place', () => {
    const reader = turning();
    reader.goTo(2);
    const mark = reader.place.mark();
    reader.goTo(4);
    expect(reader.place.isAt(mark)).toBe(false);
    reader.goTo(3);
    expect(reader.place.isAt(mark)).toBe(true);
    reader.place.returnTo(mark);
    reader.render();
    expect(reader.place.page()).toBe(2);
  });

  it('keeps the place when the bands come one after the other again', () => {
    const reader = turning();
    reader.goTo(6, 0.5);
    const position = reader.place.position();
    reader.isOneBand.set(false);
    reader.render();
    expect(reader.place.page()).toBe(6);
    expect(reader.place.position()).toBeCloseTo(position, 2);
  });
});

describe('Place, with more pages in a band', () => {
  /** 1 | 2 and 3 | 4 and 5 | …, where the even pages are lower than those beside them. */
  function spreads(count: number): Reader {
    const reader = new Reader(pages(count, PORTRAIT, LANDSCAPE));
    const firsts = Array.from({ length: Math.floor(count / 2) + 1 }, (_, band) =>
      Math.max(0, band * 2 - 1),
    );
    reader.firsts.set(firsts);
    reader.render();
    return reader;
  }

  it('stays at the page that was asked for, while its band is the first in the window', () => {
    const reader = spreads(21);
    reader.goTo(3);
    expect(reader.place.page()).toBe(3);
    expect(reader.scrollTop).toBe(STEP);
    reader.scrollTo(STEP + 500);
    expect(reader.place.page()).toBe(3);
    reader.scrollTo(STEP - 100);
    expect(reader.place.page()).toBe(1);
    reader.scrollTo(STEP + 500);
    expect(reader.place.page()).toBe(2);
  });

  it('is at the last page at the end, also beside another one', () => {
    const reader = spreads(21);
    reader.goTo(20);
    reader.scrollTo(reader.end);
    expect(reader.place.page()).toBe(21);
    expect(reader.place.position()).toBe(1);
  });

  it('stays at the end when the last page is lower than the one beside it', () => {
    const reader = new Reader([PORTRAIT, LANDSCAPE]);
    reader.height.set(100);
    reader.firsts.set([0]);
    reader.render();
    reader.scrollTo(reader.end);
    reader.render();
    expect(reader.scrollTop).toBe(STEP + SPACE - 100);
    expect(reader.place.page()).toBe(2);
    expect(reader.place.position()).toBe(1);
  });

  it('keeps the line under a page that is lower than the one beside it', () => {
    const reader = spreads(21);
    reader.goTo(2);
    reader.scrollTo(STEP + SPACE + 700);
    expect(reader.place.page()).toBe(2);
    expect(reader.place.position()).toBe(1);
    reader.zoom(2);
    expect(reader.scrollTop).toBe(1600 + SPACE + SPACE + 1400);
  });

  it('is at the page of what was looked for, while its band is the first in the window', () => {
    const reader = spreads(21);
    reader.place.scrollTo(STEP + 300, 2);
    reader.render();
    expect(reader.scrollTop).toBe(STEP + 300);
    expect(reader.place.page()).toBe(3);
    // It is in the window, but another band is before it.
    reader.place.scrollTo(STEP + 300, 4);
    expect(reader.place.page()).toBe(3);
    reader.place.scrollTo(STEP + 400, 4);
    reader.render();
    expect(reader.place.page()).toBe(3);
    reader.scrollTo(STEP + 300);
    // In the same place, in the page beside, which is lower.
    reader.place.scrollTo(STEP + 300, 1);
    reader.render();
    expect(reader.scrollTop).toBe(STEP + 300);
    expect(reader.place.page()).toBe(2);
    expect(reader.place.position()).toBeCloseTo(300 / 600, 1);
  });

  it('does not go to the next page when that one is alone again', () => {
    const reader = spreads(21);
    reader.goTo(2);
    reader.scrollTo(STEP + SPACE + 700);
    reader.firsts.set(null);
    reader.render();
    expect(reader.place.page()).toBe(2);
    expect(reader.scrollTop).toBe(STEP + SPACE + 600);
  });

  it('keeps the page and its part when the bands change', () => {
    const reader = new Reader(pages(21));
    reader.goTo(9, 0.25);
    const layouts: [number[] | null, number][] = [
      [[0, 7, 14], 1],
      [[0, 8, 9, 20], 1],
      [[0, 2, 4, 6, 8, 10], 4],
      [null, 8],
    ];
    for (const [firsts, above] of layouts) {
      reader.firsts.set(firsts);
      reader.render();
      expect(reader.scrollTop).toBe(above * STEP + 200);
      expect(reader.place.page()).toBe(9);
      expect(reader.place.position()).toBe(0.25);
    }
  });
});
