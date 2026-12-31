import { NEW } from '../../testing/note-samples';
import { addStyles, EngineHost } from '../../testing/engine-host';
import type { WjPdfNewNote, WjPdfPicture } from './note-types';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

// A pointer that no hand holds cannot be captured.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue();
});

afterEach(() => {
  vi.restoreAllMocks();
  hosts.splice(0).forEach((host) => host.unmount());
});

const PICTURE = {
  ...NEW.picture,
  id: 'a',
  page: 1,
  x: 100,
  y: 200,
  width: 80,
  height: 80,
} as WjPdfNewNote;

/** A document of 50 pages of 600 by 450 points, with this note selected on the first. */
async function opened(note: WjPdfNewNote = PICTURE, rotation: 0 | 90 = 0): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', zoom: 0.75, rotation });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
  });
  host.engine.notes.add(note);
  host.engine.notes.select('a');
  await host.until(() => expect(frame(host)).toBeTruthy());
  return host;
}

const frame = (host: EngineHost) => host.scroller.querySelector<HTMLElement>('.wj-pdf-note-frame');
const drawing = (host: EngineHost) => host.host(1)!.querySelector('.wj-pdf-notes [role="img"]')!;
const picture = (host: EngineHost) => host.engine.notes.notes()[0] as WjPdfPicture;
const placeOf = (host: EngineHost) => [picture(host).x, picture(host).y];

/** At this many pixels from the middle of an element: here a pixel is a point of the file. */
function point(target: Element, type: string, x = 0, y = 0, init: PointerEventInit = {}): void {
  const { left, top, width, height } = target.getBoundingClientRect();
  const place = { clientX: left + width / 2 + x, clientY: top + height / 2 + y };
  const common = { bubbles: true, cancelable: true, composed: true, isPrimary: true, pointerId: 1 };
  const buttons = type === 'pointermove' ? 1 : 0;
  target.dispatchEvent(new PointerEvent(type, { ...common, buttons, ...place, ...init }));
}

/** From now on, the pointer goes to places counted from where it was pressed. */
function press(target: Element) {
  const { left, top, width, height } = target.getBoundingClientRect();
  point(target, 'pointerdown');
  return (type: string, x = 0, y = 0, init: PointerEventInit = {}) =>
    point(target, type, 0, 0, {
      clientX: left + width / 2 + x,
      clientY: top + height / 2 + y,
      ...init,
    });
}

function expectFrameAround(host: EngineHost): void {
  const [around, inside] = [frame(host)!, drawing(host)].map((one) => one.getBoundingClientRect());
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    expect(around[side]).toBeCloseTo(inside[side], 0);
  }
}

describe('a drag of the note', () => {
  it('moves its drawing, and changes the note once, at the end', async () => {
    const host = await opened();
    const before = drawing(host).getBoundingClientRect();
    const go = press(frame(host)!);
    go('pointermove', 10, 5);
    go('pointermove', 30, 20);
    expect(placeOf(host)).toEqual([100, 200]);
    const during = drawing(host).getBoundingClientRect();
    expect(during.left - before.left).toBeCloseTo(30, 0);
    expect(during.top - before.top).toBeCloseTo(20, 0);
    expectFrameAround(host);
    go('pointerup', 30, 20);
    expect(placeOf(host)).toEqual([130, 180]);
    // Without waiting for who watches the notes.
    expect(drawing(host).getBoundingClientRect().left).toBeCloseTo(during.left, 0);
    host.sync();
    expectFrameAround(host);
    expect(host.engine.notes.selected()).toBe('a');
    host.engine.notes.undo();
    expect(placeOf(host)).toEqual([100, 200]);
  });

  it('is undone on the page too, before who watches the notes has seen it', async () => {
    const host = await opened();
    const before = drawing(host).getBoundingClientRect();
    const go = press(frame(host)!);
    go('pointermove', 30, 20);
    go('pointerup', 30, 20);
    host.engine.notes.undo();
    host.sync();
    expect(placeOf(host)).toEqual([100, 200]);
    expect(drawing(host).getBoundingClientRect().left).toBeCloseTo(before.left, 0);
    expectFrameAround(host);
  });

  it('goes where the hand goes, on a page that is turned', async () => {
    const host = await opened(PICTURE, 90);
    const go = press(frame(host)!);
    go('pointermove', 30, 20);
    expectFrameAround(host);
    go('pointerup', 30, 20);
    expect(placeOf(host)).toEqual([120, 230]);
  });

  it('is no drag until the hand has moved, and its end is no click', async () => {
    const host = await opened();
    let go = press(frame(host)!);
    go('pointermove', 2, 2);
    go('pointerup', 2, 2);
    expect(placeOf(host)).toEqual([100, 200]);
    go = press(frame(host)!);
    go('pointermove', 200, 0);
    go('pointerup', 200, 0);
    // Where the note was: the click would leave it.
    go('click', 0, 0);
    expect(host.engine.notes.selected()).toBe('a');
    host.sync();
    // The next one is a click again, of the note that is there.
    host.engine.notes.add({ ...PICTURE, id: 'b', x: 300, y: 200 } as WjPdfNewNote);
    host.sync();
    go = press(frame(host)!);
    go('pointerup');
    go('click');
    expect(host.engine.notes.selected()).toBe('b');
  });

  it.each([
    ['Escape', (host: EngineHost) => void key(host, 'Escape')],
    ['a cancel', (host: EngineHost) => void point(frame(host)!, 'pointercancel')],
    ['a lost pointer', (host: EngineHost) => void point(frame(host)!, 'lostpointercapture')],
    [
      'a second finger elsewhere',
      (host: EngineHost) =>
        void point(host.host(2)!, 'pointerdown', 0, 0, { isPrimary: false, pointerId: 2 }),
    ],
    [
      'a menu, which swallows its end',
      (host: EngineHost) => void point(frame(host)!, 'pointermove', 9, 9, { buttons: 0 }),
    ],
    [
      'a second finger',
      (host: EngineHost) =>
        void point(frame(host)!, 'pointerdown', 0, 0, { isPrimary: false, pointerId: 2 }),
    ],
  ])('is thrown away by %s', async (_, stop) => {
    const host = await opened();
    const before = drawing(host).getAttribute('transform');
    const go = press(frame(host)!);
    go('pointermove', 30, 20);
    expect(drawing(host).getAttribute('transform')).not.toBe(before);
    stop(host);
    expect(drawing(host).getAttribute('transform')).toBe(before);
    expectFrameAround(host);
    go('pointermove', 60, 20);
    go('pointerup', 60, 20);
    expect(placeOf(host)).toEqual([100, 200]);
    expect(drawing(host).getAttribute('transform')).toBe(before);
    expect(host.engine.notes.selected()).toBe('a');
  });

  it('gives way to a change from outside, and to a layer that is closed', async () => {
    const host = await opened();
    let go = press(frame(host)!);
    go('pointermove', 30, 20);
    host.engine.notes.change('a', { x: 300 });
    go('pointermove', 40, 20);
    go('pointerup', 40, 20);
    expect(placeOf(host)).toEqual([300, 200]);
    host.sync();
    expectFrameAround(host);

    go = press(frame(host)!);
    go('pointermove', 30, 20);
    host.engine.notes.changeLayer(picture(host).layer, { access: 'locked' });
    host.sync();
    expectFrameAround(host);
    go('pointerup', 30, 20);
    expect(placeOf(host)).toEqual([300, 200]);
    // Nor does it begin.
    const closed = drawing(host).getAttribute('transform');
    go = press(frame(host)!);
    go('pointermove', 30, 20);
    expect(drawing(host).getAttribute('transform')).toBe(closed);
  });

  it('goes on when another note changes, and the arrows wait', async () => {
    const host = await opened();
    const go = press(frame(host)!);
    go('pointermove', 30, 20);
    host.engine.notes.add({ ...PICTURE, id: 'b', x: 400 } as WjPdfNewNote);
    host.sync();
    expect(key(host, 'ArrowRight')).toBe(true);
    expectFrameAround(host);
    go('pointerup', 30, 20);
    expect(placeOf(host)).toEqual([130, 180]);
  });

  it('is only of the first button', async () => {
    const host = await opened();
    point(frame(host)!, 'pointerdown', 0, 0, { button: 2 });
    point(frame(host)!, 'pointermove', 30, 20);
    point(frame(host)!, 'pointerup', 30, 20);
    expect(placeOf(host)).toEqual([100, 200]);
  });

  it('selects no text, and gives the focus to the note', async () => {
    const host = await opened();
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    frame(host)!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(frame(host));
    point(frame(host)!, 'pointerdown');
    expect(host.scroller.className).not.toContain('wj-pdf-dragging');
  });

  it('and a click keep the note, also between its lines and with some text selected', async () => {
    const lines = [[100, 200, 200, 200, 200, 300]];
    const host = await opened({ ...NEW.drawing, id: 'a', page: 1, lines } as WjPdfNewNote);
    const words = host.scroller.appendChild(document.createTextNode('some words'));
    document.getSelection()!.selectAllChildren(words.parentElement!);
    // On the line, and far from it.
    for (const place of [-50, 0]) {
      const go = press(frame(host)!);
      go('pointerup');
      go('click', place, place < 0 ? 50 : 0);
      expect(host.engine.notes.selected()).toBe('a');
    }
    document.getSelection()!.removeAllRanges();
  });

  it('leaves a highlight where it is', async () => {
    const quads = [[300, 220, 400, 220, 300, 200, 400, 200]];
    const host = await opened({ ...NEW.highlight, id: 'a', quads } as WjPdfNewNote);
    const { pointerEvents } = getComputedStyle(frame(host)!);
    expect(pointerEvents).toBe('none');
    const go = press(frame(host)!);
    go('pointermove', 30, 20);
    go('pointerup', 30, 20);
    expect(host.engine.notes.notes()[0]).toMatchObject({ quads });
  });
});

describe('a handle', () => {
  const handles = (host: EngineHost) => [...frame(host)!.querySelectorAll('.wj-pdf-note-handle')];

  it('makes the note larger or smaller, from the corner on the other side', async () => {
    const host = await opened();
    let go = press(handles(host)[3]);
    go('pointermove', 40, 40);
    expectFrameAround(host);
    go('pointerup', 40, 40);
    expect(picture(host)).toMatchObject({ x: 100, y: 160, width: 120, height: 120 });
    host.sync();
    go = press(handles(host)[0]);
    go('pointermove', 60, 60);
    go('pointerup', 60, 60);
    expect(picture(host)).toMatchObject({ x: 160, y: 160, width: 60, height: 60 });
    host.engine.notes.undo();
    host.engine.notes.undo();
    expect(picture(host)).toMatchObject({ x: 100, y: 200, width: 80, height: 80 });
  });

  it('has the arrow of the way it goes, also on a page that is turned', async () => {
    const cursors = (host: EngineHost) =>
      handles(host).map((handle) => {
        handle.dispatchEvent(new PointerEvent('pointerenter'));
        return (handle as HTMLElement).style.cursor;
      });
    const [one, other] = ['nwse-resize', 'nesw-resize'];
    expect(cursors(await opened())).toEqual([one, other, other, one]);
    expect(cursors(await opened(PICTURE, 90))).toEqual([other, one, one, other]);
  });

  it('only pressed changes nothing, and keeps the note, which it is partly out of', async () => {
    const host = await opened();
    const go = press(handles(host)[3]);
    go('pointerup');
    go('click', 10, 10);
    expect(host.engine.notes.selected()).toBe('a');
    expect(picture(host)).toMatchObject({ x: 100, y: 200, width: 80 });
  });

  it('goes on after it is gone, when the note has become small', async () => {
    const host = await opened();
    const go = press(handles(host)[0]);
    go('pointermove', 60, 60);
    expect(getComputedStyle(handles(host)[0]).display).toBe('none');
    expect(Element.prototype.setPointerCapture).toHaveBeenCalledOnce();
    expect(vi.mocked(Element.prototype.setPointerCapture).mock.contexts).toEqual([frame(host)]);
    go('pointerup', 60, 60);
    expect(picture(host)).toMatchObject({ x: 160, y: 200, width: 20, height: 20 });
  });

  it('is one, for a small note', async () => {
    const host = await opened({ ...PICTURE, width: 20, height: 20 } as WjPdfNewNote);
    const seen = handles(host).filter((handle) => getComputedStyle(handle).display !== 'none');
    expect(seen).toEqual([handles(host)[3]]);
  });
});

function key(host: EngineHost, name: string): boolean {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  frame(host)!.dispatchEvent(event);
  return event.defaultPrevented;
}
