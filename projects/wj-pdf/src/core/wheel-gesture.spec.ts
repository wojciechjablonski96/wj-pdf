import { WheelGesture } from './wheel-gesture';

/** How many gestures there are in some events, one each `every` milliseconds. */
function gesturesIn(deltas: readonly number[], every = 16): number {
  const gesture = new WheelGesture();
  return deltas.filter((delta, index) => gesture.begins({ delta, time: 1000 + index * every }))
    .length;
}

/** What a touchpad sends for a movement of the fingers, and after they have left it. */
const SWIPE = [
  2, 6, 14, 30, 44, 52, 50, 46, 40, 35, 30, 26, 22, 19, 16, 13, 11, 9, 7, 6, 5, 4, 3, 2, 2, 1, 1,
];

describe('WheelGesture', () => {
  it('takes a movement of a touchpad for one gesture, to its end', () => {
    expect(gesturesIn(SWIPE)).toBe(1);
    expect(gesturesIn(SWIPE.map((delta) => -delta))).toBe(1);
  });

  it('takes no small step that is not even for another gesture', () => {
    expect(gesturesIn([40, 50, 30, 12, 6, 3, 1, 2, 4, 2, 5, 1, 3, 1])).toBe(1);
  });

  it('sees that the fingers move again before the last movement has ended', () => {
    expect(gesturesIn([...SWIPE.slice(0, 18), ...SWIPE])).toBe(2);
    expect(gesturesIn([...SWIPE, ...SWIPE, ...SWIPE])).toBe(3);
  });

  it('begins another one after a pause, and after a change of direction', () => {
    expect(gesturesIn([20, 20, 20], 140)).toBe(1);
    expect(gesturesIn([20, 20, 20], 160)).toBe(3);
    expect(gesturesIn([20, 20, -20, -20, 20])).toBe(3);
  });

  it('takes each notch of a mouse for a gesture', () => {
    expect(gesturesIn([100, 100, 100], 60)).toBe(3);
    // Too close for a hand.
    expect(gesturesIn([100, 100, 100], 8)).toBe(1);
  });

  it('does not take for a notch the events that a busy browser has put together', () => {
    expect(gesturesIn([52, 104, 92, 80, 66], 60)).toBe(1);
  });
});
