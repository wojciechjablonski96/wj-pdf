import {
  bandAt,
  bandOf,
  clampScale,
  columnLayout,
  bandWidth,
  documentLength,
  mountedPages,
  pageCount,
  pageFitScale,
  pageLeft,
  pagesInWindow,
  pageHeight,
  pageStart,
  pageWidthScale,
  bandLayout,
  turned,
  wholeScale,
  type Size,
} from './layout';

const PORTRAIT: Size = { width: 600, height: 800 };
const LANDSCAPE: Size = { width: 800, height: 600 };

function pages(count: number, size = PORTRAIT): Size[] {
  return Array.from({ length: count }, () => size);
}

describe('layout', () => {
  it.each([
    [1, [0, 816, 1432]],
    [0.5, [0, 416, 732]],
  ])('puts a space of 16 px before each page and at the end, at a scale of %s', (scale, all) => {
    const layout = columnLayout([PORTRAIT, LANDSCAPE], scale);
    expect([...layout.starts]).toEqual(all);
    expect(pageStart(layout, 0)).toBe(16);
    expect(pageStart(layout, 1)).toBe(all[1] + 16);
    expect(documentLength(layout)).toBe(all[2] + 16);
  });

  it('gives the height of a page without the space', () => {
    const layout = columnLayout([PORTRAIT, LANDSCAPE], 2);
    expect(pageHeight(layout, 0)).toBe(1600);
    expect(pageHeight(layout, 1)).toBe(1200);
  });

  it('works without pages', () => {
    const layout = columnLayout([], 1);
    expect(pageCount(layout)).toBe(0);
    expect(documentLength(layout)).toBe(0);
    expect(bandAt(layout, 0)).toBe(0);
    expect(mountedPages(layout, 0, 900)).toEqual({ first: 0, end: 0 });
  });

  it('finds the page at a position', () => {
    const layout = columnLayout([PORTRAIT, LANDSCAPE, PORTRAIT], 1);
    const found = [-50, 0, 15, 815, 815.9, 816, 1431, 1432, 99_999].map((y) => bandAt(layout, y));
    expect(found).toEqual([0, 0, 0, 0, 0, 1, 1, 2, 2]);
  });

  it('finds every page of 2,000', () => {
    const layout = columnLayout(pages(2000), 1.37);
    for (let index = 0; index < 2000; index++) {
      expect(bandAt(layout, layout.starts[index])).toBe(index);
      expect(bandAt(layout, layout.starts[index + 1] - 0.01)).toBe(index);
    }
  });

  it('mounts the pages in the window and one on each side', () => {
    const layout = columnLayout(pages(2000), 1);
    expect(mountedPages(layout, 0, 700)).toEqual({ first: 0, end: 2 });
    expect(mountedPages(layout, layout.starts[40] + 5, 700)).toEqual({ first: 39, end: 42 });
    expect(mountedPages(layout, layout.starts[40] + 400, 700)).toEqual({ first: 39, end: 43 });
    // The window ends in the space above page 42, which is not seen.
    expect(mountedPages(layout, layout.starts[40] + 130, 700)).toEqual({ first: 39, end: 42 });
    expect(mountedPages(layout, layout.starts[40] + 133, 700)).toEqual({ first: 39, end: 43 });
    expect(mountedPages(layout, layout.starts[1999], 700)).toEqual({ first: 1998, end: 2000 });
  });

  it('mounts the only page', () => {
    expect(mountedPages(columnLayout(pages(1), 1), 0, 700)).toEqual({ first: 0, end: 1 });
  });

  describe('with one band at a time', () => {
    const SIZES = [PORTRAIT, LANDSCAPE, PORTRAIT, PORTRAIT, LANDSCAPE];
    const one = (only: number) => bandLayout(SIZES, 0.5, [0, 1, 3], 0, only);

    it('is as high as the only band that is seen', () => {
      expect([0, 1, 2].map((only) => documentLength(one(only)))).toEqual([432, 432, 432]);
      const landscape = bandLayout([PORTRAIT, LANDSCAPE], 1, [0, 1], 0, 1);
      expect(documentLength(landscape)).toBe(16 + 600 + 16);
    });

    it('has all the pages at the same place', () => {
      expect(SIZES.map((_, index) => pageStart(one(1), index))).toEqual([16, 16, 16, 16, 16]);
    });

    it('has the same band at each position', () => {
      expect([0, 200, 5000].map((top) => bandAt(one(1), top))).toEqual([1, 1, 1]);
    });

    it('keeps in the DOM the band before and the one after', () => {
      expect(mountedPages(one(0), 0, 700)).toEqual({ first: 0, end: 3 });
      expect(mountedPages(one(1), 0, 700)).toEqual({ first: 0, end: 5 });
      expect(mountedPages(one(2), 100, 700)).toEqual({ first: 1, end: 5 });
      expect(pagesInWindow(one(1), 100, 700)).toEqual({ first: 1, end: 3 });
    });
  });

  describe('with more pages in a band', () => {
    // 1 | 2 and 3 | 4 and 5: the higher page decides where the next band begins.
    const layout = bandLayout([PORTRAIT, LANDSCAPE, PORTRAIT, PORTRAIT, LANDSCAPE], 1, [0, 1, 3]);

    it('begins each band after the highest page of the one before', () => {
      expect([...layout.starts]).toEqual([0, 816, 1632, 2448]);
      expect(documentLength(layout)).toBe(2464);
      expect(pageCount(layout)).toBe(5);
    });

    it('finds the band of each page', () => {
      expect([0, 1, 2, 3, 4].map((index) => bandOf(layout, index))).toEqual([0, 1, 1, 2, 2]);
    });

    it('puts the tops of the pages of a band on one line, each with its height', () => {
      expect([1, 2].map((index) => pageStart(layout, index))).toEqual([832, 832]);
      expect([1, 2].map((index) => pageHeight(layout, index))).toEqual([600, 800]);
    });

    it('puts the pages of a band one after the other', () => {
      const lefts = (between: number) => {
        const spaced = bandLayout(layout.sizes, 0.5, [0, 1, 3], between);
        return {
          pages: [0, 1, 2, 3, 4].map((index) => pageLeft(spaced, index)),
          bands: [0, 1, 2].map((band) => bandWidth(spaced, band)),
        };
      };
      expect(lefts(0)).toEqual({ pages: [0, 0, 400, 0, 300], bands: [300, 700, 700] });
      expect(lefts(16)).toEqual({ pages: [0, 0, 416, 0, 316], bands: [300, 716, 716] });
    });

    it('tells the pages in the window', () => {
      expect(pagesInWindow(layout, 0, 700)).toEqual({ first: 0, end: 1 });
      expect(pagesInWindow(layout, 0, 900)).toEqual({ first: 0, end: 3 });
      expect(pagesInWindow(layout, 1700, 400)).toEqual({ first: 3, end: 5 });
      expect(pagesInWindow(layout, 0, 0)).toEqual({ first: 0, end: 0 });
    });

    it('mounts whole bands', () => {
      expect(mountedPages(layout, 0, 700)).toEqual({ first: 0, end: 3 });
      expect(mountedPages(layout, 0, 900)).toEqual({ first: 0, end: 5 });
      expect(mountedPages(layout, 1700, 400)).toEqual({ first: 1, end: 5 });
    });
  });

  it('has the width of a page in a band of one', () => {
    const layout = columnLayout(pages(2, LANDSCAPE), 2);
    expect(layout.between).toBeNull();
    expect([bandWidth(layout, 1), pageLeft(layout, 1)]).toEqual([1600, 0]);
  });

  it('mounts nothing in a window without height', () => {
    expect(mountedPages(columnLayout(pages(5), 1), 0, 0)).toEqual({ first: 0, end: 0 });
  });

  it('fills the width of the window, less 32 px', () => {
    expect(pageWidthScale(1232, PORTRAIT)).toBe(2);
  });

  it.each([
    ['its height in a wide window', { width: 2000, height: 432 }, PORTRAIT, 0.5],
    ['its width in a tall window', { width: 332, height: 2000 }, PORTRAIT, 0.5],
    ['its width, when it is landscape', { width: 832, height: 832 }, LANDSCAPE, 1],
  ])('shows a whole page, less 32 px: the limit is %s', (_, window, page, scale) => {
    expect(pageFitScale(window, page)).toBe(scale);
  });

  it.each([
    [0, PORTRAIT],
    [90, LANDSCAPE],
    [180, PORTRAIT],
    [270, LANDSCAPE],
  ])('gives the size of a page turned by %i', (rotation, size) => {
    expect(turned(PORTRAIT, rotation)).toEqual(size);
  });

  it('keeps the scale between 0.1 and 10', () => {
    expect(pageWidthScale(0, PORTRAIT)).toBe(0.1);
    expect(pageFitScale({ width: 1000, height: 10 }, PORTRAIT)).toBe(0.1);
    expect(pageFitScale({ width: 1000, height: 1000 }, { width: 5, height: 5 })).toBe(10);
  });

  it('leaves no space around the page in the presentation', () => {
    expect(wholeScale({ width: 1200, height: 800 }, PORTRAIT)).toBe(1);
    expect(wholeScale({ width: 300, height: 800 }, PORTRAIT)).toBe(0.5);
    const layout = bandLayout([PORTRAIT, LANDSCAPE], 1, [0, 1], 0, 1, 0);
    expect([pageStart(layout, 1), documentLength(layout)]).toEqual([0, 600]);
    expect([0, 1.5, 50].map(clampScale)).toEqual([0.1, 1.5, 10]);
  });
});
