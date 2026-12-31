/** In pixels, for the browsers that count the wheel in lines. */
const LINE = 20;

/** How far down the wheel goes, in pixels. `page` is the length of the window that it scrolls. */
export function pixelsOf(
  { deltaMode, deltaY }: Pick<WheelEvent, 'deltaMode' | 'deltaY'>,
  page: number,
): number {
  if (deltaMode === WheelEvent.DOM_DELTA_PIXEL) {
    return deltaY;
  }
  return deltaY * (deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : page);
}
