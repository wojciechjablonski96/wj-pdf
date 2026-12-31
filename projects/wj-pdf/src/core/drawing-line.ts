import { distanceTo } from './note-shapes';

/**
 * How many points are looked at together: the time grows with their square, and a hand can go on for
 * minutes. The ends of each part are kept.
 */
const TOGETHER = 1000;

/** Marks the points between two that the line cannot do without. */
function keepBetween(
  points: readonly number[],
  ends: readonly [first: number, last: number],
  tolerance: number,
  kept: Set<number>,
): void {
  const waiting = [ends];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const [first, last] = next;
    const straight = [first, last].flatMap((at) => [points[at * 2], points[at * 2 + 1]]);
    let farthest = first;
    let most = tolerance;
    for (let at = first + 1; at < last; at++) {
      const away = distanceTo(points[at * 2], points[at * 2 + 1], straight);
      if (away > most) {
        farthest = at;
        most = away;
      }
    }
    if (farthest !== first) {
      kept.add(farthest);
      waiting.push([first, farthest], [farthest, last]);
    }
  }
}

/** A line, `x` and `y` in turn, without the points that are no farther than this from what is left. */
export function thinned(points: readonly number[], tolerance: number): number[] {
  const last = points.length / 2 - 1;
  const kept = new Set([0, last]);
  for (let first = 0; first < last; first += TOGETHER) {
    const end = Math.min(first + TOGETHER, last);
    kept.add(end);
    keepBetween(points, [first, end], tolerance, kept);
  }
  return points.filter((_, position) => kept.has(Math.floor(position / 2)));
}
