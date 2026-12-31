import { SignaturePad } from './signature-pad';

let element: HTMLElement;

beforeEach(() => {
  element = document.createElement('div');
  element.style.cssText = 'position: fixed; left: 10px; top: 20px; width: 200px; height: 100px';
  document.body.append(element);
  // The browser captures only a pointer that is really there.
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue(undefined);
});

afterEach(() => {
  element.remove();
  vi.restoreAllMocks();
});

function opened() {
  const pad = new SignaturePad();
  element.onpointerdown = (event) => pad.press(event);
  element.onpointermove = (event) => pad.move(event);
  element.onlostpointercapture = (event) => pad.release(event);
  /** `x` and `y` are on the pad. */
  const send = (type: string, x: number, y: number, init: PointerEventInit = {}) => {
    const event = new PointerEvent(type, {
      cancelable: true,
      clientX: x + 10,
      clientY: y + 20,
      pointerId: 1,
      ...init,
    });
    element.dispatchEvent(event);
    return event;
  };
  return { pad, send };
}

describe('SignaturePad', () => {
  it('has a smooth line, and what it takes', () => {
    const { pad, send } = opened();
    expect(pad.isEmpty()).toBe(true);
    expect(pad.path()).toBe('');
    expect(send('pointerdown', 10, 10).defaultPrevented).toBe(true);
    send('pointermove', 20, 30);
    send('pointermove', 40, 10);
    expect(pad.isEmpty()).toBe(false);
    expect(pad.path()).toBe('M10 10Q20 30 30 20L40 10');
    expect(pad.box()).toEqual({ x: 7.5, y: 7.5, width: 35, height: 25 });
  });

  it('has a dot, and a line after the other', () => {
    const { pad, send } = opened();
    send('pointerdown', 5, 5);
    send('lostpointercapture', 5, 5);
    send('pointermove', 50, 50);
    send('pointerdown', 20, 20);
    send('pointermove', 30, 20);
    expect(pad.path()).toBe('M5 5h.01M20 20L30 20');
  });

  it('follows one pointer, with its main button', () => {
    const { pad, send } = opened();
    send('pointerdown', 5, 5, { button: 2 });
    expect(pad.isEmpty()).toBe(true);
    send('pointerdown', 5, 5);
    send('pointerdown', 90, 90, { pointerId: 2 });
    send('pointermove', 90, 90, { pointerId: 2 });
    send('lostpointercapture', 90, 90, { pointerId: 2 });
    send('pointermove', 10, 5);
    expect(pad.path()).toBe('M5 5L10 5');
  });

  it('stays in the pad, where the reader sees it', () => {
    const { pad, send } = opened();
    send('pointerdown', 5, 5);
    send('pointermove', 900, -50);
    expect(pad.path()).toBe('M5 5L200 0');
  });

  it('has also the points between two frames', () => {
    const { pad, send } = opened();
    const at = (clientX: number, clientY: number) =>
      new PointerEvent('pointermove', { clientX, clientY });
    send('pointerdown', 0, 0);
    send('pointermove', 20, 0, { coalescedEvents: [at(20, 20), at(30, 20)] });
    expect(pad.path()).toBe('M0 0Q10 0 15 0L20 0');
  });

  it('begins again, and has an end', () => {
    const { pad, send } = opened();
    send('pointerdown', 0, 0);
    const many = Array.from({ length: 10_001 }, () => new PointerEvent('pointermove'));
    send('pointermove', 20, 0, { coalescedEvents: many });
    const path = pad.path();
    send('pointermove', 90, 90);
    send('lostpointercapture', 0, 0);
    send('pointerdown', 50, 50);
    expect(pad.path()).toBe(path);
    pad.clear();
    expect(pad.isEmpty()).toBe(true);
    send('pointerdown', 50, 50);
    expect(pad.path()).toBe('M50 50h.01');
  });
});
