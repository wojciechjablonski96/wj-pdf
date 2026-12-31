/** A gesture ends after that long without events, in milliseconds. */
const PAUSE = 150;
/** A mouse takes longer than that from a notch to the next, and a touchpad sends an event for each frame. */
const NOTCH_PAUSE = 40;
/** The least that a notch moves, in pixels. */
const NOTCH = 50;
/** In pixels: the end of a movement that goes on by itself is made of small steps that are not even. */
const NOISE = 10;

/** An event of the wheel. */
export interface WheelStep {
  /** In pixels, less than 0 when it goes up. */
  readonly delta: number;
  /** In milliseconds. */
  readonly time: number;
}

/**
 * Tells where a gesture of the wheel ends and the next begins, which the browser does not say. After the
 * fingers have left a touchpad the events go on for a second or more, each a little smaller.
 */
export class WheelGesture {
  private last: WheelStep = { delta: 0, time: -Infinity };
  /** The largest and the smallest step, in pixels, since the gesture began or began to slow down. */
  private peak = 0;
  private lowest = 0;

  /** Takes the next event. Returns whether a gesture begins with it. */
  begins(step: WheelStep): boolean {
    const { last } = this;
    const size = Math.abs(step.delta);
    const isNew =
      step.time - last.time > PAUSE ||
      step.delta > 0 !== last.delta > 0 ||
      this.growsAgain(size) ||
      this.isNotch(step);
    this.last = step;
    this.peak = isNew ? size : Math.max(this.peak, size);
    // While it grows, there is nothing to come back from.
    this.lowest = isNew || size === this.peak ? size : Math.min(this.lowest, size);
    return isNew;
  }

  /** The fingers are on the touchpad again, before the last movement has ended. */
  private growsAgain(size: number): boolean {
    return size >= NOISE && this.lowest <= this.peak / 2 && size >= 2 * this.lowest;
  }

  /** The notches of a mouse are all the same. Two events that the browser has put together are not. */
  private isNotch({ delta, time }: WheelStep): boolean {
    return (
      Math.abs(delta) >= NOTCH && delta === this.last.delta && time - this.last.time > NOTCH_PAUSE
    );
  }
}
