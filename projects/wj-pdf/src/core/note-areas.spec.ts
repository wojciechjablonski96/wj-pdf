import { areasOf } from './note-areas';

/** How many of the areas have this point in them. */
function countAt(areas: readonly (readonly number[])[], x: number, y: number): number {
  return areas.filter((area) => {
    let isIn = false;
    for (let at = 0; at < 8; at += 2) {
      const [ax, ay] = [area[at], area[at + 1]];
      const [bx, by] = [area[(at + 2) % 8], area[(at + 3) % 8]];
      if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) isIn = !isIn;
    }
    return isIn;
  }).length;
}

const box = (left: number, bottom: number, right: number, top: number) => [
  ...[left, top, right, top],
  ...[left, bottom, right, bottom],
];

/** A line of text that goes up to the right. */
const slanted = (x: number, y: number) => [x, y + 12, x + 200, y + 32, x, y, x + 200, y + 20];

describe('areasOf', () => {
  it('leaves a line as it is', () => {
    expect(areasOf([box(10, 20, 110, 40)])).toEqual([[10, 40, 110, 40, 110, 20, 10, 20]]);
  });

  it('makes one of the words of a line', () => {
    expect(areasOf([box(50, 20, 110, 40), box(10, 20, 50, 40)])).toHaveLength(1);
  });

  it.each([
    ['straight lines', [box(0, 0, 100, 20), box(50, 10, 150, 30), box(60, 5, 70, 60)]],
    ['slanted lines', [slanted(0, 0), slanted(10, 8), slanted(0, 16)]],
    ['a line across another', [box(0, 10, 200, 30), slanted(0, 0), box(90, 0, 110, 60)]],
    ['the same line twice', [slanted(0, 0), slanted(0, 0)]],
    ['a line turned by a quarter', [[20, 0, 20, 100, 40, 0, 40, 100], box(0, 40, 100, 60)]],
  ])('covers once what %s cover', (_, quads) => {
    const areas = areasOf(quads);
    const shapes = quads.map((quad) => [
      ...quad.slice(0, 4),
      ...quad.slice(6),
      ...quad.slice(4, 6),
    ]);
    for (let x = 0.37; x < 220; x += 3.1) {
      for (let y = 0.41; y < 70; y += 1.3) {
        const covered = Math.min(1, countAt(shapes, x, y));
        expect(countAt(areas, x, y), `${x} ${y}`).toBe(covered);
      }
    }
  });

  it('has no more areas than a file can have', () => {
    const tall = Array.from({ length: 1_000 }, (_, at) => box(at * 3, 0, at * 3 + 1, 5_000));
    const low = Array.from({ length: 1_000 }, (_, at) => box(4_000, at * 5, 4_010, at * 5 + 2));
    expect(areasOf([...tall, ...low])).toHaveLength(2_000);
  });
});
