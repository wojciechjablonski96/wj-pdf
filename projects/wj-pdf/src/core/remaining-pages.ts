/** The pages of a document, from 0, that are still to do. Quick also when there are very many. */
export class RemainingPages {
  /** For each page, one that is not after the first remaining from it on. `count` is the end. */
  private readonly after: Int32Array;
  /** The same going back, moved by one: 0 is the end. */
  private readonly before: Int32Array;

  constructor(private readonly count: number) {
    this.after = Int32Array.from({ length: count + 1 }, (_, index) => index);
    this.before = this.after.slice();
  }

  remove(index: number): void {
    this.after[index] = index + 1;
    this.before[index + 1] = index;
  }

  /** The nearest one from a page on, that page included, and then around. `null` when none is left. */
  from(start: number, direction: 1 | -1): number | null {
    const { count } = this;
    const first = Math.min(count - 1, Math.max(0, start));
    if (direction > 0) {
      const next = end(this.after, first);
      const index = next < count ? next : end(this.after, 0);
      return index < count ? index : null;
    }
    const index = end(this.before, first + 1) || end(this.before, count);
    return index > 0 ? index - 1 : null;
  }
}

/** Follows the steps to their end, and makes them shorter for the next time. */
function end(steps: Int32Array, from: number): number {
  let index = from;
  while (steps[index] !== index) {
    steps[index] = steps[steps[index]];
    index = steps[index];
  }
  return index;
}
