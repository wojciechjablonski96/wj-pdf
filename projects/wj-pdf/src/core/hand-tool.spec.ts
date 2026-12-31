import { addStyles, EngineHost } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';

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
  document.getSelection()?.removeAllRanges();
  hosts.splice(0).forEach((host) => host.unmount());
});

/** 50 pages of 600 by 450 points, larger than the window, with the hand. */
async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', zoom: 2, pointerTool: 'hand', ...inputs });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
  });
  host.scroller.scrollTo(100, 100);
  return host;
}

/** With links and text. */
async function openedLinks(): Promise<EngineHost> {
  const host = await opened({ src: '/wj-test/links.pdf' });
  await host.until(() => {
    expect(host.host(1)!.querySelector('.wj-pdf-text span')).toBeTruthy();
    expect(host.host(1)!.querySelector('.wj-pdf-links a')).toBeTruthy();
  });
  return host;
}

type At = readonly [x: number, y: number];

/** At this many pixels from the corner of the window of the viewer. */
function fire(
  host: EngineHost,
  type: string,
  [x, y]: At,
  init: PointerEventInit = {},
  on?: Element,
) {
  const { left, top } = host.scroller.getBoundingClientRect();
  const make = type.includes('pointer') ? PointerEvent : MouseEvent;
  const event = new make(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'mouse',
    detail: type === 'click' ? 1 : 0,
    buttons: type === 'pointermove' ? 1 : 0,
    clientX: left + x,
    clientY: top + y,
    ...init,
  });
  (on ?? host.host(1)!).dispatchEvent(event);
  return event;
}

const press = (host: EngineHost, at: At, init?: PointerEventInit, on?: Element) => {
  fire(host, 'pointerdown', at, init, on);
  return fire(host, 'mousedown', at, init, on);
};
const release = (host: EngineHost, at: At, on?: Element) => {
  fire(host, 'pointerup', at, {}, on);
  return fire(host, 'click', at, {}, on);
};
const at = ({ scroller }: EngineHost) => [scroller.scrollLeft, scroller.scrollTop];
const classes = ({ scroller }: EngineHost) => [
  scroller.classList.contains('wj-pdf-hand'),
  scroller.classList.contains('wj-pdf-holding'),
];

function selectText(host: EngineHost): string {
  const [span] = host.scroller.querySelectorAll('.wj-pdf-text span');
  document.getSelection()!.selectAllChildren(span);
  return String(document.getSelection());
}

describe('the hand', () => {
  it('moves the document in both directions, as far as the pointer', async () => {
    const host = await opened();
    expect(classes(host)).toEqual([true, false]);
    press(host, [100, 100]);
    fire(host, 'pointermove', [90, 80]);
    expect(at(host)).toEqual([110, 120]);
    expect(classes(host)).toEqual([true, true]);
    expect(Element.prototype.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    fire(host, 'pointermove', [120, 130]);
    expect(at(host)).toEqual([80, 70]);
    fire(host, 'pointerup', [120, 130]);
    fire(host, 'pointermove', [0, 0], { buttons: 0 });
    expect(at(host)).toEqual([80, 70]);
    expect(classes(host)).toEqual([true, false]);
  });

  it('slides at an edge, and moves again as soon as the pointer comes back', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 290]);
    expect(at(host)).toEqual([100, 0]);
    fire(host, 'pointermove', [100, 280]);
    expect(at(host)).toEqual([100, 10]);
  });

  it('loses nothing of the small moves', async () => {
    const host = await opened();
    press(host, [100, 100]);
    for (let step = 1; step <= 40; step++) {
      fire(host, 'pointermove', [100, 100 - step / 4]);
    }
    expect(Math.abs(host.scroller.scrollTop - 110)).toBeLessThan(1);
  });

  it('begins only after 4 pixels', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [102, 103]);
    expect(at(host)).toEqual([100, 100]);
    expect(Element.prototype.setPointerCapture).not.toHaveBeenCalled();
    fire(host, 'pointermove', [100, 104]);
    expect(at(host)).toEqual([100, 96]);
  });

  it('begins no selection, and gives the focus to the viewer without moving it', async () => {
    const host = await opened();
    expect(press(host, [100, 100]).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(host.scroller);
    expect(at(host)).toEqual([100, 100]);
    expect(host.scroller.classList).not.toContain('wj-pdf-dragging');
  });

  it('leaves the selected text after a drag, and clears it with a click', async () => {
    const host = await openedLinks();
    const text = selectText(host);
    expect(text).not.toBe('');
    press(host, [100, 100], { shiftKey: true });
    fire(host, 'pointermove', [100, 50], { shiftKey: true });
    fire(host, 'pointermove', [100, 20], { shiftKey: true });
    release(host, [100, 20]);
    expect(String(document.getSelection())).toBe(text);
    press(host, [100, 100]);
    release(host, [100, 100]);
    expect(document.getSelection()!.isCollapsed).toBe(true);
  });

  it('gives the focus to a link, and does not follow it after a drag', async () => {
    const host = await openedLinks();
    const link = host.host(1)!.querySelector<HTMLElement>('.wj-pdf-links a')!;
    const clicked = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener('click', clicked);
    expect(press(host, [100, 100], {}, link).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(link);
    fire(host, 'pointermove', [100, 80], {}, link);
    release(host, [100, 80], link);
    expect(clicked).not.toHaveBeenCalled();
    press(host, [100, 80], {}, link);
    release(host, [100, 80], link);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('drops the click of a drag, only that one, and none of the keyboard', async () => {
    const host = await opened();
    const clicked = vi.fn();
    host.scroller.addEventListener('click', clicked);
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    fire(host, 'pointerup', [100, 80]);
    fire(host, 'click', [100, 80], { detail: 0 });
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(fire(host, 'click', [100, 80]).defaultPrevented).toBe(true);
    expect(clicked).toHaveBeenCalledTimes(1);
    fire(host, 'click', [100, 80]);
    expect(clicked).toHaveBeenCalledTimes(2);

    press(host, [100, 80]);
    fire(host, 'pointermove', [100, 60]);
    fire(host, 'pointerup', [100, 60]);
    press(host, [100, 60]);
    release(host, [100, 60]);
    expect(clicked).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['a finger', { pointerType: 'touch' }],
    ['another button', { button: 1 }],
    ['another pointer than the first', { isPrimary: false }],
  ])('does not take %s', async (_, init) => {
    const host = await opened();
    expect(press(host, [100, 100], init).defaultPrevented).toBe(false);
    fire(host, 'pointermove', [100, 50], init);
    expect(at(host)).toEqual([100, 100]);
  });

  it('takes a pen', async () => {
    const host = await opened();
    press(host, [100, 100], { pointerType: 'pen' });
    fire(host, 'pointermove', [100, 50], { pointerType: 'pen' });
    expect(at(host)).toEqual([100, 150]);
  });

  it('leaves a finger to select the text as before', async () => {
    const host = await opened();
    const isSelecting = () => host.scroller.classList.contains('wj-pdf-dragging');
    press(host, [100, 100]);
    expect(isSelecting()).toBe(false);
    press(host, [100, 100], { pointerType: 'touch' });
    expect(isSelecting()).toBe(true);
  });

  it('keeps away from the scroll bars and from what is out of the viewer', async () => {
    const host = await opened();
    const { scroller } = host;
    // Where the bars take no room, a border is as they are: in the box, but not in the window.
    scroller.style.border = '20px solid';
    const { offsetWidth, offsetHeight } = scroller;
    expect(offsetWidth).toBeGreaterThanOrEqual(scroller.clientWidth + 40);
    expect(press(host, [offsetWidth - 10, 50], {}, scroller).defaultPrevented).toBe(false);
    expect(press(host, [50, offsetHeight - 10], {}, scroller).defaultPrevented).toBe(false);
    expect(press(host, [50, 50], {}, document.body).defaultPrevented).toBe(false);
    expect(press(host, [50, 50], {}, host.scroller).defaultPrevented).toBe(true);
  });
});

describe('a drag of the hand', () => {
  it.each(['pointercancel', 'lostpointercapture'])('ends with %s', async (type) => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    fire(host, type, [100, 80], { pointerId: 2 }, host.scroller);
    fire(host, 'pointermove', [100, 70]);
    expect(at(host)).toEqual([100, 130]);
    fire(host, type, [100, 70], {}, host.scroller);
    fire(host, 'pointermove', [100, 50]);
    expect(at(host)).toEqual([100, 130]);
    expect(classes(host)).toEqual([true, false]);
  });

  it('goes on when what is under a pen loses it to the viewer', async () => {
    const host = await opened();
    press(host, [100, 100], { pointerType: 'pen' });
    fire(host, 'pointermove', [100, 80], { pointerType: 'pen' });
    fire(host, 'lostpointercapture', [100, 80], { pointerType: 'pen' });
    fire(host, 'pointermove', [100, 60], { pointerType: 'pen' });
    expect(at(host)).toEqual([100, 140]);
  });

  it('opens no link when a finger comes before the end of a drag', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    fire(host, 'pointerdown', [10, 10], { pointerId: 2, pointerType: 'touch', isPrimary: true });
    fire(host, 'pointerup', [100, 80]);
    expect(fire(host, 'click', [100, 80]).defaultPrevented).toBe(true);
  });

  it('ends with a move without buttons, and with a second pointer', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    fire(host, 'pointermove', [100, 70], { buttons: 0 });
    fire(host, 'pointermove', [100, 60]);
    expect(at(host)).toEqual([100, 120]);
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 90]);
    fire(host, 'pointerdown', [10, 10], { pointerId: 2, isPrimary: false });
    fire(host, 'pointermove', [100, 50]);
    fire(host, 'pointerup', [100, 50]);
    expect(at(host)).toEqual([100, 130]);
  });

  it('waits while a tool of the notes is in use, and comes back after', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    host.engine.notes.tool.set('text');
    host.sync();
    expect(classes(host)).toEqual([false, false]);
    fire(host, 'pointermove', [100, 50]);
    expect(at(host)).toEqual([100, 120]);
    host.engine.notes.tool.set(null);
    host.sync();
    expect(classes(host)).toEqual([true, false]);
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 90]);
    expect(at(host)).toEqual([100, 130]);
  });

  it('ends with the tool of the text, with any other value and without a document', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    for (const pointerTool of ['text', 'claw'] as EngineInputs['pointerTool'][]) {
      host.give({ pointerTool });
      host.sync();
      expect(classes(host)).toEqual([false, false]);
      expect(press(host, [100, 100]).defaultPrevented).toBe(false);
      host.give({ pointerTool: 'hand' });
      host.sync();
      expect(classes(host)).toEqual([true, false]);
    }
    host.give({ src: null });
    host.sync();
    expect(classes(host)).toEqual([false, false]);
  });

  it('leaves nothing behind', async () => {
    const host = await opened();
    press(host, [100, 100]);
    fire(host, 'pointermove', [100, 80]);
    const { scroller } = host;
    const [page] = scroller.children;
    host.unmount();
    expect(classes(host)).toEqual([false, false]);
    document.body.append(scroller);
    try {
      expect(press(host, [100, 100], {}, page ?? scroller).defaultPrevented).toBe(false);
      fire(host, 'pointermove', [100, 50], {}, page ?? scroller);
      expect(classes(host)).toEqual([false, false]);
    } finally {
      scroller.remove();
    }
  });

  it('selects a note with a click, also with a text selected, and none after a drag', async () => {
    const host = await opened();
    const id = host.engine.notes.add(NEW.text)!;
    await host.until(() =>
      expect(host.scroller.querySelector('.wj-pdf-notes [role="img"]')).toBeTruthy(),
    );
    const shape = host.scroller.querySelector('.wj-pdf-notes [role="img"]')!;
    shape.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = shape.getBoundingClientRect();
    const window = host.scroller.getBoundingClientRect();
    const middle: At = [
      box.left + box.width / 2 - window.left,
      box.top + box.height / 2 - window.top,
    ];
    press(host, middle);
    fire(host, 'pointermove', [middle[0], middle[1] + 10]);
    release(host, [middle[0], middle[1] + 10]);
    expect(host.engine.notes.selected()).toBeNull();
    fire(host, 'pointermove', middle, { buttons: 0 });
    press(host, [middle[0], middle[1] + 10]);
    document.getSelection()!.selectAllChildren(document.body);
    release(host, [middle[0], middle[1] + 10]);
    expect(host.engine.notes.selected()).toBe(id);
    host.sync();

    const frame = host.scroller.querySelector('.wj-pdf-note-frame')!;
    const before = at(host);
    press(host, middle, {}, frame);
    fire(host, 'pointermove', [middle[0], middle[1] + 50], {}, frame);
    expect(at(host)).toEqual(before);
  });
});
