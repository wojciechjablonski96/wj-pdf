import { addStyles, EngineHost } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';
import { NOTE_STYLE } from './note-style';
import type { WjPdfNewNote } from './note-types';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

beforeEach(() => {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue();
});

afterEach(() => {
  vi.restoreAllMocks();
  hosts.splice(0).forEach((host) => host.unmount());
  document.documentElement.removeAttribute('dir');
  document.documentElement.style.removeProperty('font-size');
});

const PICTURE = { ...NEW.picture, page: 1, x: 100, y: 200, width: 80, height: 80 };
const picture = (more: object = {}) => ({ ...PICTURE, id: 'a', ...more }) as WjPdfNewNote;
const QUADS = [[300, 220, 400, 220, 300, 200, 400, 200]];
const highlight = (more: object = {}) =>
  ({ ...NEW.highlight, quads: QUADS, id: 'a', ...more }) as WjPdfNewNote;
const text = (more: object = {}) =>
  ({ ...NEW.text, x: 100, y: 200, id: 'a', ...more }) as WjPdfNewNote;

/** A document of 50 pages of 600 by 450 points, with this note selected on the first. */
async function opened(
  note: WjPdfNewNote = picture(),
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
  host.engine.notes.add(note);
  host.engine.notes.select('a');
  await host.until(() => expect(frame(host)).toBeTruthy());
  return host;
}

const find = (host: EngineHost, selector: string) =>
  host.scroller.querySelector<HTMLElement>(selector);
const frame = (host: EngineHost) => find(host, '.wj-pdf-note-frame');
const bar = (host: EngineHost) => find(host, '.wj-pdf-note-bar');
const button = (host: EngineHost, name: string) => find(host, `button[aria-label="${name}"]`)!;
const field = (host: EngineHost) =>
  host.scroller.querySelector<HTMLTextAreaElement>('.wj-pdf-note-bar textarea')!;
const names = (host: EngineHost) =>
  [...bar(host)!.querySelectorAll('button')].map((one) => one.getAttribute('aria-label'));
const pressed = (host: EngineHost) =>
  bar(host)!.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label');
const noteOf = (host: EngineHost) =>
  host.engine.notes.notes()[0] as unknown as Record<string, unknown>;

/** Gives a key to what has the focus. Returns whether the viewer used it. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Opens the field, and writes there as a reader does, who has not left it yet. */
function write(host: EngineHost, value: string): void {
  if (field(host).hidden) {
    button(host, 'Comment').click();
  }
  field(host).value = value;
}

const ENDS = ['Smaller', 'Larger', 'Comment', 'Delete the note'];

describe('the bar', () => {
  it('has the light colours for a highlight, which has no size of its own', async () => {
    const host = await opened(highlight());
    expect(names(host)).toEqual(['Yellow', 'Green', 'Blue', 'Pink', 'Coral', ...ENDS.slice(2)]);
    expect(pressed(host)).toBe('Yellow');
    const tools = find(host, '[role="toolbar"]')!;
    expect(tools.getAttribute('aria-label')).toBe('Selected note');
  });

  it('has the dark colours for a text, and none for a picture', async () => {
    const host = await opened(text());
    expect(names(host)).toEqual(['Black', 'Red', 'Pink', 'Green', 'Blue', ...ENDS]);
    expect(pressed(host)).toBe('Black');
    expect(names(await opened())).toEqual(ENDS);
  });

  it('speaks the language of the app', async () => {
    const host = await opened(picture(), {
      noteTexts: () => ({ noteTools: 'Nota', deleteNote: 'Elimina' }) as never,
    });
    expect(find(host, '[role="toolbar"]')!.getAttribute('aria-label')).toBe('Nota');
    expect(button(host, 'Elimina').title).toBe('Elimina');
  });

  it('goes when nothing is selected, and is another for another note', async () => {
    const host = await opened();
    const first = bar(host);
    host.engine.notes.add(highlight({ id: 'b' }));
    host.engine.notes.select('b');
    host.sync();
    expect(bar(host)).not.toBe(first);
    expect(host.scroller.querySelectorAll('.wj-pdf-note-bar')).toHaveLength(1);
    host.engine.notes.select(null);
    host.sync();
    expect(bar(host)).toBeNull();
  });

  it('is not there during a drag', async () => {
    const host = await opened();
    const { left, top } = frame(host)!.getBoundingClientRect();
    const point = (type: string, by: number) =>
      frame(host)!.dispatchEvent(
        new PointerEvent(type, {
          ...{ bubbles: true, cancelable: true, isPrimary: true, pointerId: 1 },
          ...{ clientX: left + 20 + by, clientY: top + 20, buttons: 1 },
        }),
      );
    point('pointerdown', 0);
    expect(bar(host)!.offsetHeight).toBeGreaterThan(0);
    point('pointermove', 30);
    expect(bar(host)!.offsetHeight).toBe(0);
    point('pointerup', 30);
    expect(bar(host)!.offsetHeight).toBeGreaterThan(0);
    expect(noteOf(host)['x']).toBe(130);
  });

  it('leaves the selection of the text and of the notes as they are', async () => {
    const host = await opened();
    const down = new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0 });
    bar(host)!.dispatchEvent(down);
    expect(host.scroller.matches('[class*="dragging"], [class*="selecting"]')).toBe(false);
    bar(host)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(host.engine.notes.selected()).toBe('a');
  });
});

describe('the buttons', () => {
  it('paint the note, in one step of the undo', async () => {
    const host = await opened(highlight());
    button(host, 'Blue').click();
    expect(noteOf(host)['color']).toBe('#80c7ff');
    expect(pressed(host)).toBe('Blue');
    host.engine.notes.undo();
    host.sync();
    expect(noteOf(host)['color']).toBe(NOTE_STYLE.highlight.color);
    expect(pressed(host)).toBe('Yellow');
  });

  it('keep the colour of the app, to go back to', async () => {
    const host = await opened(text({ color: '#123456' }));
    expect(pressed(host)).toBe('Another colour');
    button(host, 'Red').click();
    expect(noteOf(host)['color']).toBe('#e03131');
    button(host, 'Another colour').click();
    expect(noteOf(host)['color']).toBe('#123456');
  });

  it('have the colours of the app', async () => {
    const host = await opened(highlight());
    host.engine.notes.colors.set({ highlight: [{ name: 'Our violet', color: '#7a3cff' }] });
    host.engine.notes.select(null);
    host.sync();
    host.engine.notes.select('a');
    host.sync();
    button(host, 'Our violet').click();
    expect(noteOf(host)['color']).toBe('#7a3cff');
  });

  it('size the note from its corner at the top left', async () => {
    const host = await opened();
    button(host, 'Larger').click();
    expect(noteOf(host)).toMatchObject({ x: 100, y: 192, width: 88, height: 88 });
    button(host, 'Smaller').click();
    expect(noteOf(host)).toMatchObject({ x: 100, y: 200, width: 80, height: 80 });
  });

  it('size it from the corner that the reader sees there, on a page that is turned', async () => {
    const host = await opened(picture(), { rotation: 90 });
    button(host, 'Larger').click();
    // Turned clockwise, the corner of the file at the bottom left is at the top left.
    expect(noteOf(host)).toMatchObject({ x: 100, y: 200, width: 88, height: 88 });
  });

  it('say when a note cannot be smaller, and do nothing', async () => {
    const host = await opened(picture({ width: 8, height: 8 }));
    expect(button(host, 'Smaller').getAttribute('aria-disabled')).toBe('true');
    expect(button(host, 'Larger').getAttribute('aria-disabled')).toBe('false');
    button(host, 'Smaller').click();
    expect(noteOf(host)['width']).toBe(8);
    expect(host.engine.notes.canUndo()).toBe(true);
  });

  it('delete the note, and the focus goes to the pages', async () => {
    const host = await opened();
    button(host, 'Delete the note').focus();
    button(host, 'Delete the note').click();
    host.sync();
    expect(host.engine.notes.notes()).toEqual([]);
    expect(bar(host)).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(host.scroller));
  });
});

describe('the keys', () => {
  it('go from the note to the bar, and back', async () => {
    const host = await opened();
    frame(host)!.focus();
    expect(press('Tab')).toBe(true);
    expect(document.activeElement).toBe(button(host, 'Smaller'));
    expect(press('Tab')).toBe(false);
    expect(press('Tab', { shiftKey: true })).toBe(true);
    expect(document.activeElement).toBe(frame(host));
  });

  it('go through the buttons, which are one stop', async () => {
    const host = await opened();
    frame(host)!.focus();
    press('Tab');
    expect(press('ArrowRight')).toBe(true);
    expect(document.activeElement).toBe(button(host, 'Larger'));
    press('ArrowLeft');
    press('ArrowLeft');
    expect(document.activeElement).toBe(button(host, 'Delete the note'));
    press('ArrowRight');
    expect(document.activeElement).toBe(button(host, 'Smaller'));
    expect([press('ArrowRight', { ctrlKey: true }), press('a')]).toEqual([false, false]);
    const stops = [...bar(host)!.querySelectorAll('button')].filter((one) => one.tabIndex === 0);
    expect(stops).toEqual([button(host, 'Smaller')]);
  });

  it('go the other way where the app writes from the right', async () => {
    document.documentElement.dir = 'rtl';
    const host = await opened();
    frame(host)!.focus();
    press('Tab');
    press('ArrowLeft');
    expect(document.activeElement).toBe(button(host, 'Larger'));
  });

  it('leave the note with Escape', async () => {
    const host = await opened();
    button(host, 'Larger').focus();
    press('Escape');
    host.sync();
    expect(host.engine.notes.selected()).toBeNull();
    expect(bar(host)).toBeNull();
  });
});

describe('the comment', () => {
  it('is hidden until the reader wants it, or the note has one', async () => {
    const host = await opened();
    expect(field(host).hidden).toBe(true);
    expect(button(host, 'Comment').getAttribute('aria-expanded')).toBe('false');
    button(host, 'Comment').click();
    expect(field(host).hidden).toBe(false);
    expect(button(host, 'Comment').getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(field(host));
    const other = await opened(picture({ comment: 'Why?' }));
    expect(field(other)).toMatchObject({ hidden: false, value: 'Why?', readOnly: false });
  });

  it('is kept when the reader leaves the field, in one step', async () => {
    const host = await opened();
    write(host, 'One\nTwo');
    field(host).dispatchEvent(new Event('change', { bubbles: true }));
    expect(noteOf(host)['comment']).toBe('One\nTwo');
    host.engine.notes.undo();
    host.sync();
    expect(noteOf(host)['comment']).toBeUndefined();
    expect(field(host).value).toBe('');
  });

  it('leaves the Escape that ends a composed word to the keyboard', async () => {
    const host = await opened();
    button(host, 'Comment').click();
    expect(press('Escape', { isComposing: true })).toBe(false);
    expect(field(host).hidden).toBe(false);
    expect(host.engine.notes.selected()).toBe('a');
  });

  it('is kept with Escape, which closes only the field', async () => {
    const host = await opened();
    write(host, 'Why?');
    expect(press('Escape')).toBe(true);
    expect(noteOf(host)['comment']).toBe('Why?');
    expect(field(host).hidden).toBe(true);
    expect(document.activeElement).toBe(button(host, 'Comment'));
    expect(host.engine.notes.selected()).toBe('a');
  });

  it('is kept when the note is left while the reader writes', async () => {
    const host = await opened();
    write(host, 'Why?');
    host.engine.notes.select(null);
    host.sync();
    expect(noteOf(host)['comment']).toBe('Why?');
  });

  it('is taken away when nothing is left of it', async () => {
    const host = await opened(picture({ comment: 'Why?' }));
    write(host, ' \n ');
    field(host).dispatchEvent(new Event('change', { bubbles: true }));
    expect('comment' in noteOf(host)).toBe(false);
  });

  it('follows the app, but not over what the reader is writing', async () => {
    const host = await opened(picture({ comment: 'One' }));
    host.engine.notes.change('a', { comment: 'Two' });
    host.sync();
    expect(field(host).value).toBe('Two');
    write(host, 'Mine');
    host.engine.notes.change('a', { comment: 'Three' });
    host.sync();
    expect(field(host).value).toBe('Mine');
  });

  it('has the ends of the lines of the app, until the reader changes it', async () => {
    const host = await opened(picture({ comment: 'One\r\nTwo' }));
    field(host).dispatchEvent(new Event('change', { bubbles: true }));
    expect(noteOf(host)['comment']).toBe('One\r\nTwo');
  });

  it('is copied by the browser', async () => {
    const host = await opened(picture({ comment: 'Why?' }));
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData });
    field(host).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it.each(['locked', 'fixed'] as const)(
    'can only be read in a layer that is %s',
    async (access) => {
      const host = await opened(picture({ comment: 'Why?' }));
      const [{ id }] = host.engine.notes.layers();
      host.engine.notes.changeLayer(id, { access });
      host.sync();
      expect(field(host)).toMatchObject({ value: 'Why?', readOnly: true, hidden: false });
      expect(names(host)).toEqual([]);
      frame(host)!.focus();
      expect(press('Tab')).toBe(true);
      expect(document.activeElement).toBe(field(host));
      expect(press('Tab', { shiftKey: true })).toBe(true);
      expect(document.activeElement).toBe(frame(host));
      field(host).focus();
      press('Escape');
      expect(host.engine.notes.selected()).toBeNull();
    },
  );

  it('needs no bar when there is none to read', async () => {
    const host = await opened();
    const [{ id }] = host.engine.notes.layers();
    host.engine.notes.changeLayer(id, { access: 'fixed' });
    host.sync();
    expect(frame(host)).toBeTruthy();
    expect(bar(host)).toBeNull();
    frame(host)!.focus();
    expect(press('Tab')).toBe(false);
  });
});

describe('the place of the bar', () => {
  const boxes = (host: EngineHost) =>
    [bar(host)!, frame(host)!, host.host(1)!].map((one) => one.getBoundingClientRect());

  it('is under the note, from its left side', async () => {
    const [mine, note] = boxes(await opened());
    expect(mine.top).toBeGreaterThan(note.bottom + 6);
    expect(mine.top).toBeLessThan(note.bottom + 20);
    expect(mine.left).toBeCloseTo(note.left, 0);
  });

  it('leaves room to the handles, which grow with the letters of the reader', async () => {
    document.documentElement.style.fontSize = '32px';
    const [mine, note] = boxes(await opened());
    expect(mine.top).toBeGreaterThan(note.bottom + 24);
    expect(mine.top).toBeLessThan(note.bottom + 40);
  });

  it('is from its left side also where the app writes from the right', async () => {
    document.documentElement.dir = 'rtl';
    const [mine, note] = boxes(await opened());
    expect(mine.left).toBeCloseTo(note.left, 0);
  });

  it('is above the note at the end of the page', async () => {
    const [mine, note] = boxes(await opened(picture({ y: 5 })));
    expect(mine.bottom).toBeLessThan(note.top - 6);
    expect(mine.bottom).toBeGreaterThan(note.top - 20);
  });

  it('is over a note as tall as the page', async () => {
    const [mine, , page] = boxes(await opened(picture({ y: 5, width: 440, height: 440 })));
    expect(mine.bottom).toBeLessThanOrEqual(page.bottom);
    expect(mine.top).toBeGreaterThan(page.top + 200);
  });

  it('is for the pointer also over its note, and over a link', async () => {
    const host = await opened(picture({ y: 5, width: 440, height: 440 }));
    const under = ({ left, top, width, height }: DOMRect) =>
      document.elementFromPoint(left + width / 2, top + height / 2);
    expect(under(button(host, 'Comment').getBoundingClientRect())?.closest('button')).toBe(
      button(host, 'Comment'),
    );

    host.engine.notes.remove('a');
    host.give({ src: '/wj-test/links.pdf', zoom: 1 });
    await host.until(() => expect(find(host, '.wj-pdf-links > a')).toBeTruthy());
    const link = find(host, '.wj-pdf-links > a')!;
    const { left, top } = link.getBoundingClientRect();
    const { x, y } = host.engine.notes.placeAt(left + 1, top + 1)!;
    host.engine.notes.add(picture({ x, y: y + 8, width: 60, height: 20 }));
    host.engine.notes.select('a');
    await host.until(() => expect(bar(host)).toBeTruthy());
    const [mine, its] = [bar(host)!, link].map((one) => one.getBoundingClientRect());
    expect(mine.top).toBeLessThan(its.bottom - 4);
    expect(document.elementFromPoint(its.left + 8, its.bottom - 3)?.closest('a')).toBeNull();
  });

  it('stays in the page beside its edge', async () => {
    const [mine, , page] = boxes(await opened(picture({ x: 560, width: 30, height: 30 })));
    expect(mine.right).toBeLessThanOrEqual(page.right);
    expect(mine.width).toBeGreaterThan(100);
  });

  it('follows the turn of the reader, and the zoom', async () => {
    const host = await opened();
    for (const inputs of [{ rotation: 180 }, { rotation: 90 }, { zoom: 1.5 }] as const) {
      host.give(inputs);
      await host.until(() => {
        const [mine, note, page] = boxes(host);
        expect(mine.top - note.bottom).toBeGreaterThan(6);
        expect(mine.top - note.bottom).toBeLessThan(20);
        const room = page.right - mine.width;
        expect(mine.left).toBeCloseTo(Math.min(note.left, room), 0);
      });
    }
  });

  it('stays in the window while the note is partly there', async () => {
    const host = await opened(picture({ y: 40, width: 380, height: 380 }));
    host.resize(1000, 200);
    host.sync();
    const [mine] = boxes(host);
    const window = host.scroller.getBoundingClientRect();
    expect(mine.bottom).toBeLessThanOrEqual(window.bottom);
    expect(mine.top).toBeGreaterThanOrEqual(window.top);
  });

  it('does not go away from under the pointer', async () => {
    const host = await opened();
    const matches = vi.spyOn(bar(host)!, 'matches').mockReturnValue(true);
    const before = bar(host)!.getBoundingClientRect().top;
    button(host, 'Smaller').click();
    expect(bar(host)!.getBoundingClientRect().top).toBeCloseTo(before, 3);
    matches.mockRestore();
    bar(host)!.dispatchEvent(new PointerEvent('pointerleave'));
    expect(bar(host)!.getBoundingClientRect().top).toBeLessThan(before - 3);
  });

  it('stays when a press in it ends on the page', async () => {
    const host = await opened(picture({ comment: 'Old' }));
    const page = host.host(1)!;
    const { left, top } = page.getBoundingClientRect();
    const click = () =>
      page.dispatchEvent(
        new MouseEvent('click', { bubbles: true, clientX: left + 5, clientY: top + 5 }),
      );
    field(host).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    click();
    expect(host.engine.notes.selected()).toBe('a');
    page.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    click();
    expect(host.engine.notes.selected()).toBeNull();
  });

  it('is no place of the document', async () => {
    const host = await opened();
    const { left, top, width, height } = button(host, 'Comment').getBoundingClientRect();
    const point = [left + width / 2, top + height / 2] as const;
    expect(host.engine.notes.placeAt(...point)).toBeNull();
    host.engine.notes.select(null);
    await host.until(() => expect(bar(host)).toBeNull());
    expect(host.engine.notes.placeAt(...point)).toMatchObject({ page: 1 });
  });
});
