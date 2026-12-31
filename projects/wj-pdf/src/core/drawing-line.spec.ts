import { thinned } from './drawing-line';
import { distanceTo } from './note-shapes';

/** How far the farthest point is from what is left of its line. */
function worst(points: readonly number[], left: readonly number[]): number {
  let most = 0;
  for (let at = 0; at < points.length; at += 2) {
    let near = Infinity;
    for (let next = 0; next + 3 < left.length; next += 2) {
      near = Math.min(near, distanceTo(points[at], points[at + 1], left.slice(next, next + 4)));
    }
    most = Math.max(most, near);
  }
  return most;
}

/** A line that turns on itself, of this many points. */
const spiral = (count: number) =>
  Array.from({ length: count }, (_, at) => [
    Math.cos(at / 40) * at * 0.05,
    Math.sin(at / 40) * at * 0.05,
  ]).flat();

describe('thinned', () => {
  it('leaves a dot, and a line of two points', () => {
    expect(thinned([3, 4], 0.4)).toEqual([3, 4]);
    expect(thinned([3, 4, 3, 5], 0.4)).toEqual([3, 4, 3, 5]);
  });

  it('takes away what is on a straight line, and keeps the corners', () => {
    expect(thinned([0, 0, 10, 0.3, 20, 0, 20, 10, 20, 20], 0.4)).toEqual([0, 0, 20, 0, 20, 20]);
  });

  it('keeps where a line goes back on itself', () => {
    expect(thinned([0, 0, 50, 0, 10, 0], 0.4)).toEqual([0, 0, 50, 0, 10, 0]);
    // Its ends are the same point.
    expect(thinned([0, 0, 50, 0, 50, 50, 0, 0], 0.4)).toEqual([0, 0, 50, 0, 50, 50, 0, 0]);
  });

  it.each([10, 1000, 1001, 5000])('stays near a curve of %i points, with fewer', (count) => {
    const points = spiral(count);
    const left = thinned(points, 0.4);
    expect(worst(points, left)).toBeLessThanOrEqual(0.4);
    expect(left.slice(0, 2)).toEqual(points.slice(0, 2));
    expect(left.slice(-2)).toEqual(points.slice(-2));
    expect(left.length).toBeLessThan(points.length / 2);
  });
});
