import { signal } from './signals';
import { ThumbnailList, type ListedViewer, type ListKey } from './thumbnail-list';
import type { Watch } from './watch';

const A4 = { width: 600, height: 840 };

class FakeViewer implements ListedViewer {
  readonly page = signal(1);
  readonly pageCount = signal(100);
  readonly pageLabels = signal<readonly string[] | null>(null);
  readonly sizes = signal<Record<number, { width: number; height: number }>>({});
  readonly gone: number[] = [];

  pageSize(page: number) {
    return page <= this.pageCount() ? (this.sizes()[page] ?? A4) : null;
  }

  goTo(page: number): void {
    this.gone.push(page);
  }
}

const viewer = signal(new FakeViewer());
let list: ThumbnailList;
/** Tells the list what `watch` would. */
let tell: () => void;
const watch: Watch = (read, act) => {
  let last = read();
  act(last);
  tell = () => {
    const now = read();
    if (!Object.is(now, last)) {
      last = now;
      act(now);
    }
  };
  return () => undefined;
};

/** Rows of 100 px in a window of 350. */
beforeEach(() => {
  viewer.set(new FakeViewer());
  list = new ThumbnailList(viewer);
  list.window.set({ width: 240, height: 350 });
  list.rowHeight.set(100);
  list.attach(watch);
});

const keyOf = (key: string, more: Partial<ListKey> = {}): ListKey => ({
  key,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...more,
});
const press = (...keys: string[]) => keys.map((key) => list.press(keyOf(key)));

describe('ThumbnailList, the rows', () => {
  it('have the names of the pages, where there are', () => {
    expect(list.labelOf(1)).toBeNull();
    viewer().pageLabels.set(['i', '']);
    expect([list.labelOf(1), list.labelOf(2), list.labelOf(3)]).toEqual(['i', null, null]);
  });

  it('are those of the window, and one on each side', () => {
    expect(list.rows()).toEqual([1, 2, 3, 4, 5]);
    expect(list.height()).toBe(10_000);
    list.focus(12);
    list.top.set(1050);
    // From 11 to 14 in the window.
    expect(list.rows()).toEqual([10, 11, 12, 13, 14, 15]);
    list.top.set(9650);
    expect(list.rows()).toEqual([12, 96, 97, 98, 99, 100]);
    expect([12, 95, 96, 100].map((page) => list.isNear(page))).toEqual([false, false, true, true]);
    expect(list.topOf(97)).toBe(9600);
  });

  it('are none without a document, or when nobody sees them', () => {
    list.window.set({ width: 240, height: 0 });
    expect(list.rows()).toEqual([]);
    list.window.set({ width: 240, height: 350 });
    viewer().pageCount.set(0);
    expect(list.rows()).toEqual([]);
    expect([list.mark(), list.stop()]).toEqual([null, null]);
  });

  it('are the first and the stop until one is measured', () => {
    list.rowHeight.set(0);
    expect(list.rows()).toEqual([1]);
    viewer().page.set(40);
    expect(list.rows()).toEqual([1, 40]);
  });

  it('keep the one at the top when they get another height', () => {
    list.top.set(1050);
    list.measure(200);
    expect([list.rowHeight(), list.top()]).toEqual([200, 2100]);
    list.measure(0);
    expect(list.rowHeight()).toBe(200);
    expect(list.isReady()).toBe(true);
  });

  it('stay few in a very long document', () => {
    viewer().pageCount.set(100_000);
    list.top.set(5_000_000);
    expect(list.rows()).toHaveLength(7);
  });
});

describe('ThumbnailList, the box', () => {
  it('has the shape of page 1, within limits', () => {
    expect(list.shape()).toBeCloseTo(1.4);
    viewer().sizes.set({ 1: { width: 1, height: 14_000 } });
    expect(list.shape()).toBe(2);
    viewer().sizes.set({ 1: { width: 5000, height: 10 } });
    expect(list.shape()).toBe(0.5);
    viewer().sizes.set({ 1: { width: 0, height: 0 } });
    expect(list.shape()).toBe(1);
  });

  it('has the other pages in it, with their own shape', () => {
    viewer().sizes.set({ 2: { width: 840, height: 600 }, 3: { width: 300, height: 840 } });
    expect(list.sidesOf(1)).toEqual({ width: 100, height: 100 });
    expect(list.sidesOf(2).width).toBe(100);
    expect(list.sidesOf(2).height).toBeCloseTo((600 / 840 / 1.4) * 100);
    expect(list.sidesOf(3).width).toBeCloseTo(50);
    expect(list.sidesOf(3).height).toBe(100);
  });
});

describe('ThumbnailList, the keys', () => {
  it('begin at the page of the viewer, which may be out of the document', () => {
    viewer().page.set(40);
    expect([list.mark(), list.stop()]).toEqual([40, 40]);
    viewer().page.set(400);
    expect(list.mark()).toBe(100);
    viewer().page.set(0);
    expect(list.mark()).toBe(1);
  });

  it('go to the other rows, and stop at the ends', () => {
    const goes = (key: string) => {
      press(key);
      return list.stop();
    };
    expect(goes('ArrowUp')).toBe(1);
    expect(goes('ArrowDown')).toBe(2);
    // Three whole rows.
    expect(goes('PageDown')).toBe(5);
    expect(goes('End')).toBe(100);
    expect(goes('ArrowDown')).toBe(100);
    expect(goes('PageUp')).toBe(97);
    expect(goes('Home')).toBe(1);
    expect(viewer().gone).toEqual([]);
    list.window.set({ width: 240, height: 50 });
    expect(goes('PageDown')).toBe(2);
  });

  it('go to the page with Enter and the space', () => {
    expect(press('ArrowDown', 'Enter', 'ArrowDown', ' ')).toEqual([true, true, true, true]);
    expect(viewer().gone).toEqual([2, 3]);
  });

  it('are left to the app when they are others, or with another key', () => {
    expect(press('Tab', 'a', 'ArrowRight')).toEqual([false, false, false]);
    for (const name of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      expect(list.press(keyOf('End', { [name]: true }))).toBe(false);
      expect(list.choose(7, keyOf('', { [name]: true }))).toBe(false);
    }
    expect(list.stop()).toBe(1);
    expect(viewer().gone).toEqual([]);
    viewer().pageCount.set(0);
    expect(press('End')).toEqual([false]);
  });

  it('keep the row that has the focus until another one has it', () => {
    list.focus(1);
    list.top.set(5000);
    press('End');
    expect(list.rows().at(0)).toBe(1);
    expect(list.rows().at(-1)).toBe(100);
    list.focus(100);
    expect(list.rows()).not.toContain(1);
  });
});

describe('ThumbnailList, the row in use', () => {
  it('stays while the mark moves', () => {
    list.choose(7, keyOf(''));
    viewer().page.set(8);
    expect([list.mark(), list.stop()]).toEqual([8, 7]);
  });

  it('is forgotten with another document', () => {
    list.focus(50);
    viewer().pageCount.set(0);
    tell();
    viewer().pageCount.set(100);
    tell();
    expect(list.stop()).toBe(1);
    expect(list.rows()).toEqual([1, 2, 3, 4, 5]);
  });

  it('is forgotten with another viewer', () => {
    list.focus(50);
    viewer.set(new FakeViewer());
    tell();
    expect(list.stop()).toBe(1);
  });
});

describe('ThumbnailList, when its rows get higher', () => {
  it('keeps the row at the top, if the mark is not seen', () => {
    list.top.set(5000);
    list.measure(200);
    expect([list.top(), list.rowHeight()]).toEqual([10_000, 200]);
  });

  it('keeps the mark in the window, if it was', () => {
    viewer().page.set(50);
    // At the lower edge.
    list.top.set(4650);
    list.measure(200);
    expect(list.top()).toBe(50 * 200 - 350);
    list.measure(100);
    expect(list.top()).toBe(4825);
  });

  it('keeps the top of a mark that is higher than the window', () => {
    viewer().page.set(50);
    list.top.set(4900);
    list.measure(400);
    expect(list.top()).toBe(49 * 400);
    list.measure(100);
    expect(list.top()).toBe(4900);
  });
});
