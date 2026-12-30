import { RemainingPages } from './remaining-pages';

/** Takes all the pages, each time the nearest one. */
function order(count: number, start: number, direction: 1 | -1): number[] {
  const pages = new RemainingPages(count);
  const taken: number[] = [];
  for (
    let page = pages.from(start, direction);
    page !== null;
    page = pages.from(start, direction)
  ) {
    pages.remove(page);
    taken.push(page);
  }
  return taken;
}

describe('RemainingPages', () => {
  it.each([
    [1, [2, 3, 4, 0, 1]],
    [-1, [2, 1, 0, 4, 3]],
  ] as const)('gives the nearest one, in direction %i, and then around', (direction, expected) => {
    expect(order(5, 2, direction)).toEqual(expected);
  });

  it('follows a start that changes', () => {
    const pages = new RemainingPages(6);
    [1, 2, 4].forEach((page) => pages.remove(page));
    expect(pages.from(1, 1)).toBe(3);
    expect(pages.from(2, -1)).toBe(0);
    expect(pages.from(4, 1)).toBe(5);
    expect(pages.from(4, -1)).toBe(3);
  });

  it('takes a start out of the document', () => {
    const pages = new RemainingPages(3);
    expect(pages.from(9, 1)).toBe(2);
    expect(pages.from(-1, 1)).toBe(0);
  });

  it('is quick with many pages', () => {
    const start = performance.now();
    expect(order(100_000, 50_000, 1)).toHaveLength(100_000);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
