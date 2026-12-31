import { wheelAcross } from './wheel-across';

let scroller: HTMLElement;
let content: HTMLElement;

/** A window of 500 by 300, over a row of 2,000. */
beforeEach(() => {
  scroller = document.body.appendChild(document.createElement('div'));
  Object.assign(scroller.style, { width: '500px', height: '300px', overflow: 'auto' });
  scroller.style.scrollbarWidth = 'none';
  content = scroller.appendChild(document.createElement('div'));
  Object.assign(content.style, { width: '2000px', height: '300px' });
  scroller.addEventListener('wheel', (event) => wheelAcross(scroller, event), { passive: false });
});

afterEach(() => scroller.remove());

/** Returns whether the browser is stopped. */
function wheel(init: WheelEventInit, target: Element = scroller): boolean {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('wheelAcross', () => {
  it.each([
    ['pixels', { deltaY: 120 }, 120],
    ['lines', { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE }, 60],
    ['pages', { deltaY: 1, deltaMode: WheelEvent.DOM_DELTA_PAGE }, 500],
  ])('goes to the right with a wheel that counts in %s', (_, init, left) => {
    expect(wheel(init)).toBe(true);
    expect(scroller.scrollLeft).toBe(left);
  });

  it('goes back, and leaves the wheel to the browser at the two ends', () => {
    expect(wheel({ deltaY: -100 })).toBe(false);
    scroller.scrollLeft = 150;
    expect(wheel({ deltaY: -100 })).toBe(true);
    expect(scroller.scrollLeft).toBe(50);
    scroller.scrollLeft = 1500;
    expect(wheel({ deltaY: 100 })).toBe(false);
    expect(scroller.scrollLeft).toBe(1500);
  });

  it.each([
    ['a wheel to the side', { deltaY: 100, deltaX: 5 }],
    ['a wheel that goes nowhere', { deltaY: 0 }],
    ['Shift, that the browser turns to the side', { deltaY: 100, shiftKey: true }],
    ['Ctrl, that zooms', { deltaY: 100, ctrlKey: true }],
    ['an event that cannot be stopped', { deltaY: 100, cancelable: false }],
  ])('leaves alone %s', (_, init) => {
    expect(wheel(init)).toBe(false);
    expect(scroller.scrollLeft).toBe(0);
  });

  it('leaves alone a row that is higher than the window', () => {
    content.style.height = '320px';
    expect(wheel({ deltaY: 100 })).toBe(false);
    expect(scroller.scrollLeft).toBe(0);
  });

  it('leaves alone the fields, and what the app has taken', () => {
    const field = content.appendChild(document.createElement('textarea'));
    expect(wheel({ deltaY: 100 }, field)).toBe(false);
    content.addEventListener('wheel', (event) => event.preventDefault(), { passive: false });
    wheel({ deltaY: 100 }, content);
    expect(scroller.scrollLeft).toBe(0);
  });
});
