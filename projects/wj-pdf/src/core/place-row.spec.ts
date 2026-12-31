import { columnLayout, contentSize, rowLayout, type Layout, type Size } from './layout';
import { Place, type ScrollPosition } from './place';
import { computed, signal, type Signal } from './signals';

const SPACE = 16;
const TALL: Size = { width: 600, height: 1500 };
const LOW: Size = { width: 400, height: 300 };
/** From a tall page to the next one, at a scale of 1. */
const STEP = TALL.width + SPACE;
/** How far down the window goes on a tall page. */
const REACH = TALL.height + 2 * SPACE - 700;

/** A viewer whose pages are in a row, and its browser, which limits the scroll position. */
class Reader {
  readonly sizes = signal<readonly Size[]>([]);
  readonly scale = signal(1);
  readonly height = signal(700);
  readonly width = signal(900);
  readonly isRow = signal(true);
  readonly layout: Signal<Layout> = computed(() =>
    this.isRow() ? rowLayout(this.sizes(), this.scale()) : columnLayout(this.sizes(), this.scale()),
  );
  readonly place: Place = new Place(this.layout, this.height, this.width);
  at: ScrollPosition = { top: 0, left: 0 };
  private rendered = contentSize(this.layout());

  constructor(...sizes: Size[]) {
    this.sizes.set(sizes);
    this.render();
  }

  /** What a component does after each render. */
  render(): void {
    this.rendered = contentSize(this.layout());
    this.at = this.limited(this.at);
    this.at = this.limited(this.place.restore(this.at));
  }

  scrollTo(to: Partial<ScrollPosition>): void {
    this.at = this.limited({ ...this.at, ...to });
    this.place.scrolled(this.at);
  }

  goTo(page: number, position?: number): void {
    this.place.goTo(page, position);
    this.render();
  }

  get end(): number {
    return Math.max(0, (this.rendered.width ?? 0) - this.width());
  }

  private limited({ top, left }: ScrollPosition): ScrollPosition {
    const down = Math.max(0, this.rendered.height - this.height());
    return {
      top: Math.min(down, Math.max(0, Math.round(top))),
      left: Math.min(this.end, Math.max(0, Math.round(left))),
    };
  }
}

describe('Place, with the pages in a row', () => {
  it('follows the reader to the side', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.scrollTo({ left: STEP + 3 });
    expect(reader.place.page()).toBe(2);
    reader.render();
    expect(reader.at).toEqual({ top: 0, left: STEP + 3 });
  });

  it('is on the last page at the end, also when others are before it in the window', () => {
    const reader = new Reader(LOW, LOW, LOW, LOW);
    reader.scrollTo({ left: Infinity });
    expect(reader.place.page()).toBe(4);
  });

  it('goes to a part of the height of a page, from its left edge', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.scrollTo({ left: 100, top: 40 });
    reader.goTo(2, 0.4);
    expect(reader.at).toEqual({ top: 600, left: STEP });
    expect(reader.place.position()).toBe(0.4);
    reader.goTo(3);
    expect(reader.at).toEqual({ top: 0, left: 2 * STEP });
  });

  it('goes no further down than the end of the page', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.goTo(2, 0.9);
    expect(reader.at.top).toBe(REACH);
    reader.render();
    expect(reader.at.top).toBe(REACH);
    expect(reader.place.position()).toBe(0.9);
  });

  it('keeps the line and the column at another zoom', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.scrollTo({ left: STEP + SPACE + 300 });
    reader.scrollTo({ top: 300 });
    reader.scale.set(2);
    reader.render();
    expect(reader.place.page()).toBe(2);
    expect(reader.at).toEqual({ top: 600, left: 2 * TALL.width + 2 * SPACE + 600 });
  });

  it('does not lose the line of a page when the reader goes only to the side', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.scrollTo({ top: 300 });
    reader.scrollTo({ left: STEP + 100 });
    expect(reader.place.position()).toBeCloseTo(300 / TALL.height);
    reader.render();
    expect(reader.at).toEqual({ top: 300, left: STEP + 100 });
  });

  it('does not drift with steps too small to be seen', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    for (let top = 1; top <= 50; top++) {
      reader.scrollTo({ top, left: 10 * top });
    }
    reader.render();
    expect(reader.at).toEqual({ top: 50, left: 500 });
  });

  describe('that is lower than the window', () => {
    it('leaves the reader where they are beside it', () => {
      const reader = new Reader(LOW, TALL, LOW, TALL, TALL);
      reader.scrollTo({ top: 500 });
      reader.render();
      expect(reader.at.top).toBe(500);
      expect(reader.place.position()).toBe(0);
      reader.goTo(3);
      expect(reader.at.top).toBe(500);
    });

    it('keeps the part of it that was asked for', () => {
      const reader = new Reader(LOW, TALL, LOW, TALL, TALL);
      reader.goTo(3, 0.5);
      reader.scrollTo({ top: 200 });
      reader.scrollTo({ left: reader.at.left + 50 });
      reader.render();
      expect(reader.place.position()).toBe(0.5);
      reader.isRow.set(false);
      reader.render();
      expect(reader.place.page()).toBe(3);
      expect(reader.place.position()).toBeGreaterThanOrEqual(0.5);
    });

    it('gives the line on the screen to the page that comes after it', () => {
      const reader = new Reader(LOW, TALL, LOW, TALL, TALL);
      reader.scrollTo({ top: 300 });
      reader.scrollTo({ left: LOW.width + SPACE + 20 });
      expect(reader.place.page()).toBe(2);
      expect(reader.place.position()).toBeCloseTo(300 / TALL.height);
      reader.render();
      expect(reader.at.top).toBe(300);
    });
  });

  it('keeps the page and the line when the pages go in a row, and back', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.isRow.set(false);
    reader.render();
    reader.goTo(3, 0.2);
    expect(reader.at.top).toBe(2 * (TALL.height + SPACE) + 300);
    reader.isRow.set(true);
    reader.render();
    expect([reader.place.page(), reader.at]).toEqual([3, { top: 300, left: 2 * STEP }]);
    reader.isRow.set(false);
    reader.render();
    expect([reader.place.page(), reader.at]).toEqual([
      3,
      { top: 2 * (TALL.height + SPACE) + 300, left: 0 },
    ]);
  });

  it('says the same place in every layout after a scroll that ends in the space before a page', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    const placeIn = (isRow: boolean) => {
      reader.isRow.set(isRow);
      reader.render();
      return [reader.place.page(), reader.place.position(), reader.at] as const;
    };
    reader.scrollTo({ left: 2 * STEP + SPACE + 60 });
    expect(placeIn(false)).toEqual([3, 0, { top: 2 * (TALL.height + SPACE), left: 0 }]);
    expect(placeIn(true)).toEqual([3, 0, { top: 0, left: 2 * STEP + SPACE + 60 }]);
    placeIn(false);
    reader.scrollTo({ top: TALL.height + SPACE + 12 });
    const position = reader.place.position();
    expect(position).toBeCloseTo(12 / TALL.height);
    expect(placeIn(true)).toEqual([2, position, { top: 0, left: STEP }]);
    expect(placeIn(false)[2].top).toBe(TALL.height + SPACE + 12);
  });

  it('forgets the column of a page that the reader has left', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.scrollTo({ left: 300 });
    reader.isRow.set(false);
    reader.render();
    reader.scrollTo({ top: TALL.height + SPACE + 10 });
    reader.isRow.set(true);
    reader.render();
    expect([reader.place.page(), reader.at.left]).toEqual([2, STEP]);
  });

  it('is hidden without a width', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.goTo(3);
    reader.width.set(0);
    reader.place.scrolled({ top: 0, left: 0 });
    reader.place.restore({ top: 0, left: 0 });
    reader.width.set(900);
    reader.render();
    expect([reader.place.page(), reader.at.left]).toEqual([3, 2 * STEP]);
  });

  describe('and marks', () => {
    it('are the same place on the same line and column', () => {
      const reader = new Reader(TALL, TALL, TALL, TALL);
      reader.goTo(2, 0.2);
      const mark = reader.place.mark();
      expect(reader.place.isAt(mark)).toBe(true);
      reader.scrollTo({ top: 400 });
      expect(reader.place.isAt(mark)).toBe(false);
      reader.scrollTo({ top: 300 });
      expect(reader.place.isAt(mark)).toBe(true);
      reader.scrollTo({ left: STEP + 30 });
      expect(reader.place.isAt(mark)).toBe(false);
      reader.place.returnTo(mark);
      reader.render();
      expect(reader.at).toEqual({ top: 300, left: STEP });
    });
  });
});

describe('Place, that brings a part of a page into the window of a row', () => {
  const part = (left: number, top: number) => ({
    left,
    right: left + 0.1,
    top,
    bottom: top + 0.02,
  });

  it('that moves nothing when it is seen', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.scrollTo({ top: 100, left: 20 });
    const mark = reader.place.mark();
    reader.place.bring(1, part(0.1, 0.3), 700);
    expect(reader.place.isUnmoved(mark)).toBe(true);
  });

  it('from the side, with its page at the edge', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.place.bring(2, part(0.7, 0.1), 700);
    reader.render();
    expect([reader.place.page(), reader.at]).toEqual([3, { top: 0, left: 2 * STEP }]);
  });

  it('from above or below, in the middle of the window', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.place.bring(0, part(0.7, 0.49), 700);
    reader.render();
    expect(reader.at).toEqual({ top: SPACE + 750 - 350, left: 0 });
  });

  it('in the middle of the window that was, when it is hidden', () => {
    const reader = new Reader(TALL, TALL, TALL, TALL);
    reader.height.set(0);
    reader.render();
    reader.place.bring(2, part(0.1, 0.49), 700);
    reader.render();
    reader.height.set(700);
    reader.render();
    expect(reader.at).toEqual({ top: SPACE + 750 - 350, left: 2 * STEP });
  });

  it('in the middle, of a page wider than the window', () => {
    const wide = { width: 3000, height: 400 };
    const reader = new Reader(TALL, wide, TALL);
    reader.place.bring(1, part(0.45, 0.5), 700);
    reader.render();
    expect([reader.place.page(), reader.at.left]).toEqual([2, STEP + SPACE + 1500 - 450]);
    reader.place.bring(1, part(0, 0.5), 700);
    reader.render();
    expect([reader.place.page(), reader.at.left]).toEqual([2, STEP]);
  });

  it('at the end, where a lower page is the last one', () => {
    const reader = new Reader(LOW, LOW, TALL, LOW);
    reader.width.set(1200);
    reader.render();
    reader.place.bring(2, part(0.5, 0.49), 700);
    reader.render();
    expect(reader.at).toEqual({ top: SPACE + 750 - 350, left: reader.end });
    reader.render();
    expect(reader.at.top).toBe(SPACE + 750 - 350);
  });
});
