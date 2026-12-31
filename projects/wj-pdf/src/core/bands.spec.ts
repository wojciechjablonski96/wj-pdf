import {
  hasPairs,
  hasSpreads,
  spreadBand,
  spreadBands,
  spreadSize,
  spreadStart,
  toScroll,
  toSpread,
  wrappedBands,
} from './bands';

const PORTRAIT = { width: 600, height: 800 };
const LANDSCAPE = { width: 800, height: 600 };

describe('The spreads', () => {
  it.each([
    ['none', [0, 1, 2, 3, 4]],
    ['odd', [0, 2, 4]],
    ['even', [0, 1, 3]],
  ] as const)('begin with these pages: %s', (spread, firsts) => {
    expect(spreadBands(5, spread)).toEqual(firsts);
    expect(spreadBands(0, spread)).toEqual([]);
    const starts = [0, 1, 2, 3, 4].map((index) => spreadStart(index, spread));
    expect([...new Set(starts)]).toEqual(firsts);
  });

  it.each([
    ['none', 1, LANDSCAPE],
    ['odd', 0, { width: 1400, height: 800 }],
    ['odd', 1, { width: 1400, height: 800 }],
    ['odd', 2, PORTRAIT],
    ['even', 0, PORTRAIT],
    ['even', 1, { width: 1400, height: 800 }],
    ['even', 2, { width: 1400, height: 800 }],
  ] as const)('take the width of their pages: %s, page %i', (spread, index, size) => {
    expect(spreadSize([PORTRAIT, LANDSCAPE, PORTRAIT], index, spread)).toEqual(size);
  });

  it('have no pair when there is no second page for it', () => {
    expect([1, 2, 3].map((count) => hasPairs(count, 'none'))).toEqual([false, false, false]);
    expect([1, 2, 3].map((count) => hasPairs(count, 'odd'))).toEqual([false, true, true]);
    expect([1, 2, 3].map((count) => hasPairs(count, 'even'))).toEqual([false, false, true]);
  });
});

describe('The band of a page', () => {
  it.each(['none', 'odd', 'even'] as const)('is the one that has it, when it is %s', (spread) => {
    const bands = spreadBands(9, spread);
    for (let index = 0; index < 9; index++) {
      expect(bands[spreadBand(index, spread)]).toBe(spreadStart(index, spread));
    }
  });
});

describe('The bands of the wrapped scroll', () => {
  it('take the pages that fit in the window, with the space between them and at the sides', () => {
    const sizes = Array.from({ length: 5 }, () => PORTRAIT);
    const room = 32 + 2 * 600 + 16;
    expect(wrappedBands(sizes, 1, room)).toEqual([0, 2, 4]);
    expect(wrappedBands(sizes, 1, room - 1)).toEqual([0, 1, 2, 3, 4]);
    expect(wrappedBands(sizes, 0.5, room)).toEqual([0, 3]);
  });

  it('have one page when it is wider than the window, or the window has no width', () => {
    expect(wrappedBands([PORTRAIT, LANDSCAPE, PORTRAIT], 1, 100)).toEqual([0, 1, 2]);
    expect(wrappedBands([PORTRAIT, LANDSCAPE], 1, 0)).toEqual([0, 1]);
    expect(wrappedBands([], 1, 1000)).toEqual([]);
  });

  it('have more pages where they are narrower', () => {
    const sizes = [LANDSCAPE, PORTRAIT, PORTRAIT, PORTRAIT, LANDSCAPE];
    expect(wrappedBands(sizes, 1, 1500)).toEqual([0, 2, 4]);
  });
});

it.each([
  ['vertical', true],
  ['horizontal', false],
  ['wrapped', false],
  ['page', true],
] as const)('The scroll %s can have the pages in pairs: %s', (scroll, can) => {
  expect(hasSpreads(scroll)).toBe(can);
});

describe('The values of an app without types', () => {
  it('count as those of the start when they do not exist', () => {
    expect(
      ['vertical', 'horizontal', 'wrapped', 'page', 'sideways', null].map((value) =>
        toScroll(value),
      ),
    ).toEqual(['vertical', 'horizontal', 'wrapped', 'page', 'vertical', 'vertical']);
    expect(['none', 'odd', 'even', 'both', undefined].map((value) => toSpread(value))).toEqual([
      'none',
      'odd',
      'even',
      'none',
      'none',
    ]);
  });
});
