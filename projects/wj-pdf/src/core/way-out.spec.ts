import { followWayOut } from './way-out';

let page: HTMLElement;
let isSelecting: boolean;
let stop: AbortController;

beforeEach(() => {
  page = document.body.appendChild(document.createElement('div'));
  page.className = 'wj-pdf-text';
  page.style.cssText = 'position: fixed; inset: 0; background: white; font: 20px/20px monospace';
  page.innerHTML =
    '<span style="position: absolute; left: 50px; top: 50px">first line</span>' +
    '<span style="position: absolute; left: 50px; top: 100px">second</span>';
  isSelecting = true;
  stop = new AbortController();
  followWayOut(() => isSelecting, stop.signal);
});

afterEach(() => {
  stop.abort();
  document.getSelection()!.removeAllRanges();
  page.remove();
  vi.restoreAllMocks();
});

const words = (index = 0) => page.querySelectorAll('span')[index].firstChild!;
const selected = () => String(document.getSelection());

/** A letter of a line: its middle. */
function letter(offset: number, index = 0): [x: number, y: number] {
  const range = document.createRange();
  range.setStart(words(index), offset);
  range.setEnd(words(index), offset + 1);
  const { left, top, width, height } = range.getBoundingClientRect();
  return [left + width / 2, top + height / 2];
}

function send(type: string, [x, y]: [x: number, y: number], init: PointerEventInit = {}): void {
  const at = { bubbles: true, isPrimary: true, buttons: 1, clientX: x, clientY: y };
  document.elementFromPoint(x, y)!.dispatchEvent(new PointerEvent(type, { ...at, ...init }));
}

/** The pointer goes down on a letter, and the browser puts the start of the selection there. */
function press(offset: number, index = 0): void {
  send('pointerdown', letter(offset, index));
  document.getSelection()!.collapse(words(index), offset);
}

/** The pointer goes to a blank after the line, in as many moves as a real one needs. */
function leave(y: number, init?: PointerEventInit): void {
  send('pointermove', [380, y], init);
  send('pointermove', [400, y], init);
}

describe('followWayOut', () => {
  it('waits for the second move, or the browser would drag the text away', () => {
    press(2);
    send('pointermove', [380, letter(2)[1]]);
    expect(selected()).toBe('');
    send('pointermove', [400, letter(2)[1]]);
    expect(selected()).toBe('rst line');
  });

  it('selects up to the end of a line that the pointer has left at once', () => {
    press(2);
    leave(letter(2)[1]);
    expect(selected()).toBe('rst line');
  });

  it('selects back to the start of a line', () => {
    press(5);
    send('pointermove', letter(3));
    send('pointermove', [5, letter(3)[1]]);
    expect(selected()).toBe('first');
  });

  it('selects up to where the pointer has left the line, above or below', () => {
    press(0);
    send('pointermove', letter(6));
    const [x] = letter(7);
    send('pointermove', [x, 90]);
    expect(selected()).toMatch(/^first l?i?$/);
  });

  it('keeps the start on another line', () => {
    press(3);
    send('pointermove', letter(1, 1));
    send('pointermove', [400, letter(1, 1)[1]]);
    expect(selected().replaceAll(/\s/g, '')).toBe('stlinesecond');
  });

  it('leaves to the browser what stays on the text, or on a blank', () => {
    press(2);
    send('pointermove', letter(6));
    send('pointermove', letter(8));
    expect(selected()).toBe('');
    // Over the line, from one side of it to the other.
    send('pointerdown', [400, 60]);
    send('pointermove', [380, 60]);
    send('pointermove', [5, 60]);
    expect(selected()).toBe('');
  });

  it('leaves a selection of words, and one that the reader carries away', () => {
    send('pointerdown', letter(2));
    document.getSelection()!.setBaseAndExtent(words(), 0, words(), 5);
    send('pointermove', letter(3));
    send('pointermove', [400, letter(3)[1]]);
    expect(selected()).toBe('first');
  });

  it('goes on with a selection from a press with Shift', () => {
    document.getSelection()!.setBaseAndExtent(words(), 0, words(), 5);
    send('pointerdown', letter(5), { shiftKey: true });
    leave(letter(5)[1]);
    expect(selected()).toBe('first line');
  });

  it('is only for a drag that selects, with one pointer that is no finger', () => {
    const away = (init?: PointerEventInit) => {
      press(2);
      leave(letter(2)[1], init);
      return selected();
    };
    expect(away({ pointerType: 'touch' })).toBe('');
    expect(away({ isPrimary: false })).toBe('');
    expect(away({ buttons: 0 })).toBe('');
    isSelecting = false;
    expect(away()).toBe('');
  });

  it('does nothing when the text is no longer on the way', () => {
    press(2);
    page.querySelector('span')!.style.top = '300px';
    leave(60);
    expect(selected()).toBe('');
  });

  it('works in a browser that only knows the older way to find a letter', () => {
    const { prototype } = Document;
    const newer = Object.getOwnPropertyDescriptor(prototype, 'caretPositionFromPoint')!;
    Reflect.deleteProperty(prototype, 'caretPositionFromPoint');
    try {
      press(2);
      leave(letter(2)[1]);
    } finally {
      Object.defineProperty(prototype, 'caretPositionFromPoint', newer);
    }
    expect(selected()).toBe('rst line');
  });
});
