import {
  clampScale,
  mountedPages,
  pageAt,
  pageCount,
  pageHeight,
  pageOffsets,
  pageWidthScale,
  type Size,
} from './layout';

const PORTRAIT: Size = { width: 600, height: 800 };
const LANDSCAPE: Size = { width: 800, height: 600 };

function pages(count: number, size = PORTRAIT): Size[] {
  return Array.from({ length: count }, () => size);
}

describe('layout', () => {
  it('puts a space of 10 px after each page, at every scale', () => {
    expect([...pageOffsets([PORTRAIT, LANDSCAPE], 1)]).toEqual([0, 810, 1420]);
    expect([...pageOffsets([PORTRAIT, LANDSCAPE], 0.5)]).toEqual([0, 410, 720]);
  });

  it('gives the height of a page without the space', () => {
    const offsets = pageOffsets([PORTRAIT, LANDSCAPE], 2);
    expect(pageHeight(offsets, 0)).toBe(1600);
    expect(pageHeight(offsets, 1)).toBe(1200);
  });

  it('works without pages', () => {
    const offsets = pageOffsets([], 1);
    expect(pageCount(offsets)).toBe(0);
    expect(pageAt(offsets, 0)).toBe(0);
    expect(mountedPages(offsets, 0, 900)).toEqual({ first: 0, end: 0 });
  });

  it('finds the page at a position', () => {
    const offsets = pageOffsets([PORTRAIT, LANDSCAPE, PORTRAIT], 1);
    const found = [-50, 0, 799, 805, 809.9, 810, 1419, 1420, 99_999].map((y) => pageAt(offsets, y));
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
    expect(mountedPages(offsets, offsets[1999], 700)).toEqual({ first: 1998, end: 2000 });
  });

  it('mounts the only page', () => {
    expect(mountedPages(pageOffsets(pages(1), 1), 0, 700)).toEqual({ first: 0, end: 1 });
  });

  it('mounts nothing in a window without height', () => {
    expect(mountedPages(pageOffsets(pages(5), 1), 0, 0)).toEqual({ first: 0, end: 0 });
  });

  it('fills the width of the window, less 24 px', () => {
    expect(pageWidthScale(1224, PORTRAIT)).toBe(2);
  });

  it('keeps the scale between 0.1 and 10', () => {
    expect(pageWidthScale(0, PORTRAIT)).toBe(0.1);
    expect([0, 1.5, 50].map(clampScale)).toEqual([0.1, 1.5, 10]);
  });
});
