import {
  clampScale,
  documentHeight,
  mountedPages,
  pageAt,
  pageCount,
  pageFitScale,
  pageHeight,
  pageOffsets,
  pageTop,
  pageWidthScale,
  turned,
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
    const offsets = pageOffsets([PORTRAIT, LANDSCAPE], scale);
    expect([...offsets]).toEqual(all);
    expect(pageTop(offsets, 0)).toBe(16);
    expect(pageTop(offsets, 1)).toBe(all[1] + 16);
    expect(documentHeight(offsets)).toBe(all[2] + 16);
  });

  it('gives the height of a page without the space', () => {
    const offsets = pageOffsets([PORTRAIT, LANDSCAPE], 2);
    expect(pageHeight(offsets, 0)).toBe(1600);
    expect(pageHeight(offsets, 1)).toBe(1200);
  });

  it('works without pages', () => {
    const offsets = pageOffsets([], 1);
    expect(pageCount(offsets)).toBe(0);
    expect(documentHeight(offsets)).toBe(0);
    expect(pageAt(offsets, 0)).toBe(0);
    expect(mountedPages(offsets, 0, 900)).toEqual({ first: 0, end: 0 });
  });

  it('finds the page at a position', () => {
    const offsets = pageOffsets([PORTRAIT, LANDSCAPE, PORTRAIT], 1);
    const found = [-50, 0, 15, 815, 815.9, 816, 1431, 1432, 99_999].map((y) => pageAt(offsets, y));
    expect(found).toEqual([0, 0, 0, 0, 0, 1, 1, 2, 2]);
  });

  it('finds every page of 2,000', () => {
    const offsets = pageOffsets(pages(2000), 1.37);
    for (let index = 0; index < 2000; index++) {
      expect(pageAt(offsets, offsets[index])).toBe(index);
      expect(pageAt(offsets, offsets[index + 1] - 0.01)).toBe(index);
    }
  });

  it('mounts the pages in the window and one on each side', () => {
    const offsets = pageOffsets(pages(2000), 1);
    expect(mountedPages(offsets, 0, 700)).toEqual({ first: 0, end: 2 });
    expect(mountedPages(offsets, offsets[40] + 5, 700)).toEqual({ first: 39, end: 42 });
    expect(mountedPages(offsets, offsets[40] + 400, 700)).toEqual({ first: 39, end: 43 });
    // The window ends in the space above page 42, which is not seen.
    expect(mountedPages(offsets, offsets[40] + 130, 700)).toEqual({ first: 39, end: 42 });
    expect(mountedPages(offsets, offsets[40] + 133, 700)).toEqual({ first: 39, end: 43 });
    expect(mountedPages(offsets, offsets[1999], 700)).toEqual({ first: 1998, end: 2000 });
  });

  it('mounts the only page', () => {
    expect(mountedPages(pageOffsets(pages(1), 1), 0, 700)).toEqual({ first: 0, end: 1 });
  });

  it('mounts nothing in a window without height', () => {
    expect(mountedPages(pageOffsets(pages(5), 1), 0, 0)).toEqual({ first: 0, end: 0 });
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
    expect([0, 1.5, 50].map(clampScale)).toEqual([0.1, 1.5, 10]);
  });
});
