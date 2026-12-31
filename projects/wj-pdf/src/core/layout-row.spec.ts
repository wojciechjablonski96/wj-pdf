import {
  bandAt,
  bandOf,
  columnLayout,
  contentSize,
  documentLength,
  mountedPages,
  pageLength,
  pagesInWindow,
  pageStart,
  rowLayout,
  type Size,
} from './layout';

const PORTRAIT: Size = { width: 600, height: 800 };
const LANDSCAPE: Size = { width: 800, height: 600 };

describe('The row', () => {
  it.each([
    [1, [0, 616, 1432]],
    [0.5, [0, 316, 732]],
  ])('puts each page at the right of the one before, at a scale of %s', (scale, all) => {
    const layout = rowLayout([PORTRAIT, LANDSCAPE], scale);
    expect([...layout.starts]).toEqual(all);
    expect(pageStart(layout, 1)).toBe(all[1] + 16);
    expect(documentLength(layout)).toBe(all[2] + 16);
    expect(bandOf(layout, 1)).toBe(1);
  });

  it('measures the pages by their width, and the column by their height', () => {
    expect(pageLength(rowLayout([PORTRAIT], 2), 0)).toBe(1200);
    expect(pageLength(columnLayout([PORTRAIT], 2), 0)).toBe(1600);
  });

  it('is as high as its highest page, and as wide as all of them', () => {
    expect(contentSize(rowLayout([LANDSCAPE, PORTRAIT], 0.5))).toEqual({ width: 748, height: 432 });
  });

  it('leaves its width to the window when it is a column', () => {
    expect(contentSize(columnLayout([LANDSCAPE, PORTRAIT], 1))).toEqual({
      width: null,
      height: 1448,
    });
  });

  it('takes no room without pages', () => {
    expect(contentSize(rowLayout([], 1))).toEqual({ width: 0, height: 0 });
  });

  it('finds the page at a position from the left', () => {
    const layout = rowLayout([PORTRAIT, LANDSCAPE, PORTRAIT], 1);
    expect([-50, 0, 615, 616, 1431, 1432, 99_999].map((x) => bandAt(layout, x))).toEqual([
      0, 0, 0, 1, 1, 2, 2,
    ]);
  });

  it('mounts the pages in the window and one on each side', () => {
    const layout = rowLayout(
      Array.from({ length: 10 }, () => PORTRAIT),
      1,
    );
    const left = 4 * 616 + 100;
    expect(pagesInWindow(layout, left, 1000)).toEqual({ first: 4, end: 6 });
    expect(mountedPages(layout, left, 1000)).toEqual({ first: 3, end: 7 });
  });
});
