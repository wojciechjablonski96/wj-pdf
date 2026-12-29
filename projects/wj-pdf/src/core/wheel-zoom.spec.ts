import { wheelZoom } from './wheel-zoom';

const { DOM_DELTA_PIXEL, DOM_DELTA_LINE, DOM_DELTA_PAGE } = WheelEvent;
const STEP = Math.exp(0.1);

describe('wheelZoom', () => {
  it.each([
    ['a step of a mouse, up', DOM_DELTA_PIXEL, -100, STEP],
    ['a step of a mouse, down', DOM_DELTA_PIXEL, 100, 1 / STEP],
    ['a small part of a pinch', DOM_DELTA_PIXEL, -2.5, Math.exp(0.025)],
    ['one line', DOM_DELTA_LINE, -1, STEP],
    ['three lines', DOM_DELTA_LINE, 3, 1 / STEP],
    ['a page', DOM_DELTA_PAGE, -1, STEP],
    ['no pixels', DOM_DELTA_PIXEL, 0, 1],
    ['no lines', DOM_DELTA_LINE, 0, 1],
  ])('multiplies the zoom for %s', (_, deltaMode, deltaY, factor) => {
    expect(wheelZoom(1, { deltaMode, deltaY })).toBeCloseTo(factor, 10);
    expect(wheelZoom(2, { deltaMode, deltaY })).toBeCloseTo(2 * factor, 10);
  });

  it('comes back to the same zoom', () => {
    const near = wheelZoom(1.5, { deltaMode: DOM_DELTA_PIXEL, deltaY: -100 });
    expect(wheelZoom(near, { deltaMode: DOM_DELTA_PIXEL, deltaY: 100 })).toBeCloseTo(1.5, 10);
  });

  it.each([
    [9.9, -100, 10],
    [10, -100, 10],
    [0.101, 100, 0.1],
    [0.1, 100, 0.1],
  ])('keeps %s within the limits', (zoom, deltaY, expected) => {
    expect(wheelZoom(zoom, { deltaMode: DOM_DELTA_PIXEL, deltaY })).toBe(expected);
  });

  it('counts each large event as a step', () => {
    let zoom = 1;
    for (let i = 0; i < 8; i++) {
      zoom = wheelZoom(zoom, { deltaMode: DOM_DELTA_PIXEL, deltaY: -15 });
    }
    expect(zoom).toBeCloseTo(STEP ** 8, 10);
  });
});
