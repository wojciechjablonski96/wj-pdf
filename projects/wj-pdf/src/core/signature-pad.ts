import { computed, signal } from './signals';

interface Point {
  readonly x: number;
  readonly y: number;
}

/** In pixels of the pad. */
export const INK = 2.5;
/** Some minutes of drawing. More would only make the pad slow. */
const MAX_POINTS = 10_000;

const short = (value: number) => String(Math.round(value * 100) / 100);
const middle = (one: Point, other: Point): Point => ({
  x: (one.x + other.x) / 2,
  y: (one.y + other.y) / 2,
});
const pair = ({ x, y }: Point) => `${short(x)} ${short(y)}`;

/** A smooth line: it goes through the middle of each two points, and bends at the points. */
function pathOf(line: readonly Point[]): string {
  const last = line.at(-1)!;
  const bends = line
    .slice(1, -1)
    .map((point, index) => `Q${pair(point)} ${pair(middle(point, line[index + 2]))}`);
  // A line without any length would not be painted, and the dot of an i has none.
  const end = line.length > 1 ? `L${pair(last)}` : 'h.01';
  return `M${pair(line[0])}${bends.join('')}${end}`;
}

/** Where the reader draws a signature, with the mouse, a pen or a finger. */
export class SignaturePad {
  private readonly lines = signal<readonly (readonly Point[])[]>([]);
  /** The one that draws. A second finger, or the palm of the hand, does not. */
  private pointer: number | null = null;
  private count = 0;

  /** As in the `d` of a `<path>`. */
  readonly path = computed(() =>
    this.lines()
      .map((line) => pathOf(line))
      .join(''),
  );
  readonly isEmpty = computed(() => this.lines().length === 0);
  /** What the lines take, with their thickness. */
  readonly box = computed(() => {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { x, y } of this.lines().flat()) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    return {
      x: left - INK,
      y: top - INK,
      width: right - left + 2 * INK,
      height: bottom - top + 2 * INK,
    };
  });

  press(event: PointerEvent): void {
    if (event.button !== 0 || this.pointer !== null || this.count >= MAX_POINTS) {
      return;
    }
    const pad = event.currentTarget as Element;
    // Or the browser would select the text around.
    event.preventDefault();
    pad.setPointerCapture(event.pointerId);
    this.pointer = event.pointerId;
    this.count++;
    this.lines.update((lines) => [...lines, [this.pointOf(event, pad)]]);
  }

  move(event: PointerEvent): void {
    if (event.pointerId !== this.pointer) {
      return;
    }
    const pad = event.currentTarget as Element;
    // The browser gives one event for each frame: a fast hand has made more. Not on a page without `https`.
    const all = event.getCoalescedEvents?.() ?? [];
    const points = (all.length > 0 ? all : [event])
      .slice(0, MAX_POINTS - this.count)
      .map((each) => this.pointOf(each, pad));
    this.count += points.length;
    this.lines.update((lines) => [...lines.slice(0, -1), [...lines.at(-1)!, ...points]]);
  }

  release(event: PointerEvent): void {
    if (event.pointerId === this.pointer) {
      this.pointer = null;
    }
  }

  /** The next press begins a new line, whatever happened to the last pointer. */
  stop(): void {
    this.pointer = null;
  }

  clear(): void {
    this.stop();
    this.count = 0;
    this.lines.set([]);
  }

  private pointOf({ clientX, clientY }: PointerEvent, pad: Element): Point {
    const { left, top, width, height } = pad.getBoundingClientRect();
    // The pointer is held also out of the pad, where the reader would not see the line.
    return {
      x: Math.min(Math.max(clientX - left, 0), width),
      y: Math.min(Math.max(clientY - top, 0), height),
    };
  }
}
