import { isField } from './select-all';
import { pixelsOf } from './wheel-pixels';

/**
 * Moves a row of pages with a wheel that goes only up and down, when there is nothing to scroll that way.
 * At the ends of the row it is for what is around the viewer, as in the other scrolls.
 */
export function wheelAcross(scroller: HTMLElement, event: WheelEvent): void {
  const { cancelable, defaultPrevented, ctrlKey, shiftKey, deltaX, deltaY } = event;
  const isPlain = deltaY !== 0 && deltaX === 0 && !(ctrlKey || shiftKey);
  // One pixel for the browser, which rounds the two heights on their own.
  const isWhole = scroller.scrollHeight - scroller.clientHeight <= 1;
  if (!isPlain || !isWhole || !cancelable || defaultPrevented || isField(event.composedPath()[0])) {
    return;
  }
  const { scrollLeft, scrollWidth, clientWidth } = scroller;
  const rest = deltaY < 0 ? scrollLeft : scrollWidth - clientWidth - scrollLeft;
  if (rest >= 1) {
    event.preventDefault();
    scroller.scrollBy({ left: pixelsOf(event, clientWidth), behavior: 'instant' });
  }
}
