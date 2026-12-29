import { clampScale } from './layout';

/** The most that one event counts. A step of a mouse is about 100 pixels, a pinch sends a few at a time. */
const STEP = 10;

/** The zoom after a wheel event with Ctrl: a step changes it by about 10 %. */
export function wheelZoom(
  zoom: number,
  { deltaMode, deltaY }: Pick<WheelEvent, 'deltaMode' | 'deltaY'>,
): number {
  const delta =
    deltaMode === WheelEvent.DOM_DELTA_PIXEL
      ? Math.min(STEP, Math.max(-STEP, deltaY))
      : STEP * Math.sign(deltaY);
  return clampScale(zoom * Math.exp(-delta / 100));
}
