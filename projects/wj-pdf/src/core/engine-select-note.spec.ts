import { NEW } from '../../testing/note-samples';
import { addStyles, EngineHost } from '../../testing/engine-host';
import type { EngineInputs } from './engine';
import type { WjPdfNewNote } from './note-types';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  document.getSelection()?.removeAllRanges();
});

/** A document of 50 pages of 600 by 450 points, with these notes drawn on the first. */
async function opened(
  notes: readonly WjPdfNewNote[],
  inputs: Partial<EngineInputs> = {},
): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', zoom: 0.75, ...inputs });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
  });
  notes.forEach((note) => host.engine.notes.add(note));
  await host.until(() =>
    expect(host.host(1)!.querySelectorAll('.wj-pdf-notes [role="img"]')).toHaveLength(notes.length),
  );
  return host;
}

const PICTURE = { ...NEW.picture, page: 1, x: 100, y: 200, width: 60, height: 40 };
const HIGHLIGHT = { ...NEW.highlight, quads: [[300, 220, 400, 220, 300, 200, 400, 200]] };
const picture = (id: string, more: object = {}) => ({ ...PICTURE, id, ...more }) as WjPdfNewNote;
const highlight = (id: string) => ({ ...HIGHLIGHT, id }) as WjPdfNewNote;

const frame = (host: EngineHost) => host.scroller.querySelector<HTMLElement>('.wj-pdf-note-frame');

/** Clicks a place of the first page, upright, as a reader does: the scroller gets the focus first. */
function click(host: EngineHost, x: number, y: number, init: MouseEventInit = {}): void {
  const { left, top, width, height } = host.host(1)!.getBoundingClientRect();
  const point = { clientX: left + (x / 600) * width, clientY: top + (1 - y / 450) * height };
  host.scroller.focus();
  host
    .host(1)!
    .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...point, ...init }));
}

/** Gives a key to what has the focus. Returns whether the viewer used it. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
}

const placesOf = (host: EngineHost) =>
  host.engine.notes.notes().map((note) => 'x' in note && [note.x, note.y]);

describe('a click', () => {
  it('selects the note under it, and gives it the focus', async () => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    expect(host.engine.notes.selected()).toBe('a');
    expect(document.activeElement).toBe(frame(host));
    const box = frame(host)!.getBoundingClientRect();
    const image = host.host(1)!.querySelector('[role="img"]')!.getBoundingClientRect();
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      expect(box[side]).toBeCloseTo(image[side], 0);
    }
    host.sync();
    expect(frame(host)!.getAttribute('aria-label')).toBe('picture');
    expect(frame(host)!.getAttribute('role')).toBe('application');
    click(host, 500, 50);
    host.sync();
    expect(host.engine.notes.selected()).toBeNull();
    expect(frame(host)).toBeNull();
    expect(document.activeElement).toBe(host.scroller);
  });

  it('takes the highest, and a highlight is under the others', async () => {
    const over = picture('b', { x: 380, y: 190 });
    const host = await opened([picture('a'), picture('c', { x: 130 }), over, highlight('d')]);
    const picked = (x: number, y: number) => {
      click(host, x, y);
      return host.engine.notes.selected();
    };
    expect(picked(110, 210)).toBe('a');
    expect(picked(140, 210)).toBe('c');
    expect(picked(390, 210)).toBe('b');
    expect(picked(320, 210)).toBe('d');
    host.sync();
    expect(frame(host)!.getAttribute('role')).toBe('group');
  });

  it('leaves the place clicked in the text, which Safari forgets with the focus', async () => {
    const host = await opened([highlight('a')]);
    const words = host.scroller.appendChild(document.createTextNode('some words'));
    const selection = document.getSelection()!;
    selection.collapse(words, 4);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this === frame(host)) {
        selection.removeAllRanges();
      }
    });
    click(host, 320, 210);
    expect(focus.mock.contexts).toContain(frame(host));
    focus.mockRestore();
    expect(host.engine.notes.selected()).toBe('a');
    expect([selection.anchorNode, selection.anchorOffset]).toEqual([words, 4]);
  });

  it('on a link is of the link', async () => {
    const host = await opened([picture('a')]);
    const layer = host.host(1)!.appendChild(document.createElement('div'));
    layer.className = 'wj-pdf-links';
    layer.innerHTML = '<a href="https://example.com/">out</a>';
    const { left, top, width, height } = host.host(1)!.getBoundingClientRect();
    const point = { clientX: left + (130 / 600) * width, clientY: top + (230 / 450) * height };
    // After the viewer has heard it, so that the test does not leave its page.
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, ...point });
    layer.firstElementChild!.dispatchEvent(click);
    expect(host.engine.notes.selected()).toBeNull();
    // The same place is on the note.
    host.host(1)!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...point }));
    expect(host.engine.notes.selected()).toBe('a');
  });

  it('is only for the main button, with no text selected, when nobody has taken it', async () => {
    const host = await opened([picture('a')]);
    const { notes } = host.engine;
    click(host, 130, 220, { button: 1 });
    expect(notes.selected()).toBeNull();
    const text = host.host(1)!.appendChild(document.createElement('p'));
    text.textContent = 'words';
    document.getSelection()!.selectAllChildren(text);
    click(host, 130, 220);
    expect(notes.selected()).toBeNull();
    document.getSelection()!.removeAllRanges();
    host.scroller.addEventListener('click', (event) => event.preventDefault(), {
      once: true,
      capture: true,
    });
    click(host, 130, 220);
    expect(notes.selected()).toBeNull();
    click(host, 130, 220);
    expect(notes.selected()).toBe('a');
  });

  it('that selects text leaves the note', async () => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    const text = host.host(1)!.appendChild(document.createElement('p'));
    text.textContent = 'words';
    document.getSelection()!.selectAllChildren(text);
    click(host, 130, 220, { shiftKey: true });
    expect(host.engine.notes.selected()).toBeNull();
    expect(frame(host)).toBeNull();
    expect(document.getSelection()!.toString()).toBe('words');
  });
});

describe('the keys on the selected note', () => {
  it('the arrows move it, as far as its middle is on the page', async () => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    expect(press('ArrowRight')).toBe(true);
    // Before anything was drawn again.
    expect(press('ArrowUp', { shiftKey: true })).toBe(true);
    expect(placesOf(host)).toEqual([[101, 210]]);
    host.sync();
    expect(document.activeElement).toBe(frame(host));
    for (let time = 0; time < 30; time++) press('ArrowLeft', { shiftKey: true });
    expect(placesOf(host)).toEqual([[-30, 210]]);
    expect(press('ArrowLeft')).toBe(true);
    expect(press('ArrowLeft', { ctrlKey: true })).toBe(false);
  });

  it.each([
    [90, [100, 201]],
    [180, [99, 200]],
    [270, [100, 199]],
  ] as const)('the arrows are those of the reader on pages turned by %i', async (rotation, to) => {
    const host = await opened([picture('a')], { rotation });
    host.engine.notes.select('a');
    host.sync();
    frame(host)!.focus();
    press('ArrowRight');
    expect(placesOf(host)).toEqual([to]);
  });

  it('a key that is held is one step', async () => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    press('ArrowRight');
    press('ArrowRight', { repeat: true });
    press('ArrowRight', { repeat: true });
    press('ArrowRight');
    host.engine.notes.undo();
    expect(placesOf(host)).toEqual([[103, 200]]);
    host.engine.notes.undo();
    expect(placesOf(host)).toEqual([[100, 200]]);
  });

  it('a highlight, and a note of a layer that is not open, stay where they are', async () => {
    const host = await opened([picture('a'), highlight('b')]);
    const { notes } = host.engine;
    click(host, 320, 210);
    expect([press('ArrowRight'), press('Delete')]).toEqual([false, true]);
    expect(notes.notes()).toHaveLength(1);
    click(host, 130, 220);
    notes.changeLayer(notes.layers()[0].id, { access: 'locked' });
    expect([press('ArrowRight'), press('Delete')]).toEqual([false, false]);
    host.sync();
    expect(frame(host)!.getAttribute('role')).toBe('group');
    expect(placesOf(host)).toEqual([[100, 200]]);
  });

  it.each(['Delete', 'Backspace'])('%s deletes it, and says so', async (key) => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    expect(press(key)).toBe(true);
    host.sync();
    expect(host.engine.notes.notes()).toEqual([]);
    expect(host.engine.notes.said()?.what).toBe('noteDeleted');
    expect(document.activeElement).toBe(host.scroller);
  });

  it('Escape leaves it, and is of the app when there is none', async () => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    expect(press('Escape')).toBe(true);
    expect(host.engine.notes.selected()).toBeNull();
    expect(document.activeElement).toBe(host.scroller);
    expect(press('Escape')).toBe(false);
  });
});

describe('the frame', () => {
  it('leaves with its page, and comes back without the focus', async () => {
    const host = await opened([picture('a')]);
    click(host, 130, 220);
    host.engine.goTo(30);
    await host.until(() => expect(host.host(1)).toBeUndefined());
    expect(document.activeElement).toBe(host.scroller);
    expect(host.engine.notes.selected()).toBe('a');
    host.engine.goTo(1);
    await host.until(() => expect(frame(host)).not.toBeNull());
    expect(document.activeElement).toBe(host.scroller);
  });

  it('does not take the focus when the app selects', async () => {
    const host = await opened([picture('a')]);
    host.engine.notes.goTo('a');
    host.sync();
    expect(frame(host)).not.toBeNull();
    expect(document.activeElement).not.toBe(frame(host));
  });

  it('is as wide as the words of a text', async () => {
    const text = { ...NEW.text, id: 'a', x: 100, y: 300, text: 'iiii\nWWWWWW' } as WjPdfNewNote;
    const host = await opened([text]);
    host.engine.notes.select('a');
    host.sync();
    const lines = [...host.host(1)!.querySelectorAll('tspan')];
    const widest = Math.max(...lines.map((line) => line.getBoundingClientRect().width));
    // The browser rounds each letter at each size: a pixel or two.
    expect(frame(host)!.getBoundingClientRect().width).toBeCloseTo(widest, -1);
  });
});

it('the keys undo and redo, and say so only when something was done', async () => {
  const host = await opened([picture('a')]);
  const { notes } = host.engine;
  host.scroller.focus();
  expect(press('z', { ctrlKey: true })).toBe(true);
  expect([notes.notes().length, notes.said()?.what]).toEqual([0, 'undone']);
  expect(press('y', { ctrlKey: true })).toBe(true);
  expect([notes.notes().length, notes.said()?.what]).toEqual([1, 'redone']);
  expect(press('y', { ctrlKey: true })).toBe(false);
  expect(notes.said()?.count).toBe(2);
});
