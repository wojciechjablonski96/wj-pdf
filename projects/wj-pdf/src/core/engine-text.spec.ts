import { addStyles, EngineHost } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';
import type { WjPdfNewNote, WjPdfNoteStyle, WjPdfTextNote } from './note-types';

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
  document.querySelectorAll('.of-the-app').forEach((element) => element.remove());
});

/** 50 pages of 600 by 450 points. At this zoom a pixel is a point of the file. */
async function shown(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', zoom: 0.75, ...inputs });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
    expect(host.host(2)?.querySelector('canvas')).toBeTruthy();
  });
  return host;
}

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = await shown(inputs);
  host.engine.notes.tool.set('text');
  await host.until(() => expect(host.scroller.classList).toContain('wj-pdf-writing'));
  return host;
}

const notesOf = (host: EngineHost) => host.engine.notes.notes() as readonly WjPdfTextNote[];
const wordsOf = (host: EngineHost) => notesOf(host).map(({ text }) => text);
const fieldsOf = (host: EngineHost) => [
  ...host.scroller.querySelectorAll('.wj-pdf-note-field textarea'),
];
const drawnText = (host: EngineHost) =>
  host.scroller.querySelector<SVGElement>('.wj-pdf-notes text');
const frameOf = (host: EngineHost) =>
  host.scroller.querySelector<HTMLElement>('.wj-pdf-note-frame')!;
const said = (host: EngineHost) => host.engine.notes.said()?.what ?? null;
/** The field that has the focus. */
const field = () => document.activeElement as HTMLTextAreaElement;

const setStyle = ({ engine: { notes } }: EngineHost, text: Partial<WjPdfNoteStyle['text']>) =>
  notes.style.update((style) => ({ ...style, text: { ...style.text, ...text } }));

type At = readonly [x: number, y: number];

/** What a press of the pointer tells, at this many pixels from the corner of a page. */
function click(host: EngineHost, [x, y]: At, page = 1, init: MouseEventInit = {}): MouseEvent {
  const { left, top } = host.host(page)!.getBoundingClientRect();
  const all = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: left + x,
    clientY: top + y,
    detail: 1,
    ...init,
  };
  const target = document.elementFromPoint(all.clientX, all.clientY) ?? host.host(page)!;
  target.dispatchEvent(new PointerEvent('pointerdown', { ...all, isPrimary: true, pointerId: 1 }));
  target.dispatchEvent(new PointerEvent('pointerup', { ...all, isPrimary: true, pointerId: 1 }));
  const event = new MouseEvent('click', all);
  target.dispatchEvent(event);
  return event;
}

function clickTwice(host: EngineHost, at: At) {
  click(host, at);
  host.sync();
  click(host, at, 1, { detail: 2 });
  const { left, top } = host.host(1)!.getBoundingClientRect();
  const [clientX, clientY] = [left + at[0], top + at[1]];
  const init = { bubbles: true, cancelable: true, composed: true, detail: 2, clientX, clientY };
  const target = document.elementFromPoint(clientX, clientY) ?? host.host(1)!;
  target.dispatchEvent(new MouseEvent('dblclick', init));
}

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  document.activeElement!.dispatchEvent(event);
  return event;
}

function type(text: string) {
  field().value = text;
  field().dispatchEvent(new InputEvent('input', { bubbles: true }));
}

function write(host: EngineHost, text: string, at: At, page = 1) {
  click(host, at, page);
  type(text);
}

const TEXT = { ...NEW.text, page: 1, x: 100, y: 400, size: 20, rotation: 0, text: 'Old' };

/** With a text on the first page, that the reader has selected. */
async function selected(host: EngineHost, note: object = TEXT): Promise<string> {
  const id = host.engine.notes.add(note as WjPdfNewNote)!;
  await host.until(() => expect(drawnText(host)).toBeTruthy());
  host.engine.notes.select(id);
  await host.until(() => expect(frameOf(host)).toBeTruthy());
  frameOf(host).focus();
  return id;
}

describe('Engine: a new text', () => {
  it('writes where the reader clicks, until they click elsewhere', async () => {
    const host = await opened();
    expect(click(host, [100, 50]).defaultPrevented).toBe(true);
    expect(field().tagName).toBe('TEXTAREA');
    expect(field().getAttribute('aria-label')).toBeTruthy();
    expect(notesOf(host)).toEqual([]);
    type('Two\nlines  \n');
    click(host, [400, 300]);
    // The middle of the first line, of 14 points, is under the pointer.
    expect(notesOf(host)).toEqual([
      expect.objectContaining({
        kind: 'text',
        page: 1,
        text: 'Two\nlines',
        x: expect.closeTo(100, -1) as number,
        y: 409.45,
        size: 14,
        color: '#000000',
        rotation: 0,
      }),
    ]);
    expect(said(host)).toBe('written');
    // The click has only ended the text. The words are seen until the note is.
    expect(fieldsOf(host)).toHaveLength(1);
    await host.until(() => expect(drawnText(host)).toBeTruthy());
    expect(fieldsOf(host)).toEqual([]);
    expect(host.engine.notes.tool()).toBe('text');
    click(host, [400, 300]);
    expect(fieldsOf(host)).toHaveLength(1);
  });

  it('is one step to undo', async () => {
    const host = await opened();
    write(host, 'Word', [100, 50]);
    field().blur();
    expect(wordsOf(host)).toEqual(['Word']);
    host.engine.notes.undo();
    host.sync();
    expect(notesOf(host)).toEqual([]);
    expect(fieldsOf(host)).toEqual([]);
  });

  it('has the style that the app has set', async () => {
    const host = await opened();
    setStyle(host, { color: '#ff0000', size: 30 });
    click(host, [100, 50]);
    const { color, fontSize } = getComputedStyle(field());
    expect([color, fontSize]).toEqual(['rgb(255, 0, 0)', '30px']);
  });

  it('is no note when nothing is written, and another click opens another field', async () => {
    const host = await opened();
    write(host, ' \n ', [100, 50]);
    const first = field();
    click(host, [300, 200]);
    expect(field()).not.toBe(first);
    expect(fieldsOf(host)).toHaveLength(1);
    expect(notesOf(host)).toEqual([]);
    expect(said(host)).toBeNull();
  });

  it('lies where its note will be', async () => {
    const host = await opened();
    setStyle(host, { size: 40 });
    write(host, 'Same place', [100, 50]);
    const before = field().getBoundingClientRect();
    field().blur();
    await host.until(() => expect(drawnText(host)).toBeTruthy());
    const after = drawnText(host)!.getBoundingClientRect();
    expect(after.left).toBeCloseTo(before.left, 0);
    expect(Math.abs(after.top - before.top)).toBeLessThan(6);
    // One more blank, for the caret.
    expect(before.width - after.width).toBeGreaterThan(0);
    expect(before.width - after.width).toBeLessThan(14);
  });

  it('is under the pointer also in an app that is written from right to left', async () => {
    document.documentElement.dir = 'rtl';
    const host = await opened();
    write(host, 'Word', [100, 50]);
    const page = host.host(1)!.getBoundingClientRect();
    expect(Math.abs(field().getBoundingClientRect().left - page.left - 100)).toBeLessThan(1);
    field().blur();
    expect(Math.abs(notesOf(host)[0].x - 100)).toBeLessThan(1);
  });

  it('stays on the page', async () => {
    const host = await opened();
    write(host, 'A long line that begins near the edge', [590, 445]);
    const page = host.host(1)!.getBoundingClientRect();
    const box = field().getBoundingClientRect();
    expect(box.right).toBeLessThanOrEqual(page.right + 1);
    expect(box.bottom).toBeLessThanOrEqual(page.bottom + 1);
    field().blur();
    const [{ x, y }] = notesOf(host);
    expect(x).toBeCloseTo(box.left - page.left, -1);
    expect(y).toBeGreaterThan(17);
    expect(y).toBeLessThan(22);
  });

  it('is upright as the reader sees the page', async () => {
    const host = await opened({ rotation: 90 });
    write(host, 'Turned', [100, 50]);
    const box = field().getBoundingClientRect();
    expect(box.width).toBeGreaterThan(box.height);
    const page = host.host(1)!.getBoundingClientRect();
    expect(Math.abs(box.left - page.left - 100)).toBeLessThan(1);
    expect(Math.abs(box.top + box.height / 2 - page.top - 50)).toBeLessThan(1);
    field().blur();
    expect(notesOf(host)[0]).toMatchObject({ rotation: 90, text: 'Turned' });
  });
});

describe('Engine: the end of a new text', () => {
  it('gives the focus to the note after Escape, and then ends the tool', async () => {
    const host = await opened();
    write(host, 'Word', [100, 50]);
    expect(key('Escape', { isComposing: true }).defaultPrevented).toBe(false);
    expect(fieldsOf(host)).toHaveLength(1);
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(wordsOf(host)).toEqual(['Word']);
    expect(host.engine.notes.selected()).toBe(notesOf(host)[0].id);
    await host.until(() => expect(document.activeElement).toBe(frameOf(host)));
    key('Escape');
    expect(host.engine.notes.selected()).toBeNull();
    expect(host.engine.notes.tool()).toBe('text');
    host.sync();
    key('Escape');
    expect(host.engine.notes.tool()).toBeNull();
  });

  it('gives the focus to the pages after Escape in an empty field', async () => {
    const host = await opened();
    click(host, [100, 50]);
    key('Escape');
    expect(fieldsOf(host)).toEqual([]);
    expect(document.activeElement).toBe(host.scroller);
    expect(host.engine.notes.tool()).toBe('text');
  });

  it('does not take the focus back from where the reader has gone', async () => {
    const host = await opened();
    write(host, 'Word', [100, 50]);
    key('Escape');
    const button = document.body.appendChild(document.createElement('button'));
    button.className = 'of-the-app';
    button.focus();
    await host.until(() => expect(fieldsOf(host)).toEqual([]));
    expect(document.activeElement).toBe(button);
  });

  it('leaves the texts that are there, the frame and the other buttons of the mouse', async () => {
    const host = await opened();
    const id = await selected(host);
    host.engine.notes.select(null);
    await host.until(() => expect(frameOf(host)).toBeNull());
    click(host, [110, 60]);
    expect(host.engine.notes.selected()).toBe(id);
    expect(fieldsOf(host)).toEqual([]);
    await host.until(() => expect(frameOf(host)).toBeTruthy());
    click(host, [110, 60]);
    click(host, [300, 200], 1, { detail: 0 });
    expect(fieldsOf(host)).toEqual([]);
  });

  it('writes over a note that is no text', async () => {
    const host = await opened();
    const lines = [[100, 400, 200, 300]];
    host.engine.notes.add({ ...NEW.drawing, page: 1, lines, thickness: 20 } as WjPdfNewNote);
    await host.until(() =>
      expect(host.scroller.querySelector('.wj-pdf-notes [role="img"]')).toBeTruthy(),
    );
    click(host, [150, 100]);
    expect(fieldsOf(host)).toHaveLength(1);
    expect(host.engine.notes.selected()).toBeNull();
  });

  it('leaves the clicks in the field alone', async () => {
    const host = await opened();
    write(host, 'Some words', [100, 50]);
    const mine = field();
    expect(click(host, [120, 50]).defaultPrevented).toBe(false);
    expect(field()).toBe(mine);
    expect(fieldsOf(host)).toEqual([mine]);
  });

  it('keeps what is written when the tool is left, or the page goes away', async () => {
    const host = await opened();
    write(host, 'First', [100, 50]);
    host.engine.notes.tool.set(null);
    host.sync();
    expect(wordsOf(host)).toEqual(['First']);
    expect(fieldsOf(host)).toEqual([]);
    expect(host.scroller.classList).not.toContain('wj-pdf-writing');
    host.engine.notes.tool.set('text');
    await host.until(() => expect(host.scroller.classList).toContain('wj-pdf-writing'));
    // The field moves back, to stay on the page.
    write(host, 'Second, a long line', [590, 200]);
    host.engine.goTo(40);
    await host.until(() => expect(host.host(1)?.querySelector('canvas')).toBeFalsy());
    expect(wordsOf(host)).toEqual(['First', 'Second, a long line']);
    expect(notesOf(host)[1].x).toBeLessThan(520);
  });

  it('throws away what was written on the notes that the app has replaced', async () => {
    const host = await opened();
    write(host, 'Lost', [100, 50]);
    expect(host.engine.notes.apply(host.engine.notes.export()).status).toBe('applied');
    host.sync();
    expect(notesOf(host)).toEqual([]);
    expect(fieldsOf(host)).toEqual([]);
  });

  it('says when there is no more room', async () => {
    const host = await opened();
    write(host, 'Word', [100, 50]);
    vi.spyOn(host.engine.notes, 'addAll').mockReturnValue(null);
    field().blur();
    expect(said(host)).toBe('notWritten');
    expect(fieldsOf(host)).toEqual([]);
  });
});

describe('Engine: the text tool from the keyboard', () => {
  /** The app sets the tool in the click of its button, which has this detail. */
  async function pressed(detail: number): Promise<EngineHost> {
    const host = await shown();
    const button = document.body.appendChild(document.createElement('button'));
    button.className = 'of-the-app';
    button.addEventListener('click', () => host.engine.notes.tool.set('text'));
    button.focus();
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    await host.until(() => expect(host.scroller.classList).toContain('wj-pdf-writing'));
    return host;
  }

  it('opens a field in the middle of what is seen', async () => {
    const host = await pressed(0);
    expect(fieldsOf(host)).toEqual([field()]);
    const { left, top, height } = field().getBoundingClientRect();
    const view = host.scroller.getBoundingClientRect();
    expect(left).toBeGreaterThan(view.left);
    expect(left).toBeLessThan(view.right);
    expect(top).toBeGreaterThan(view.top);
    expect(top + height).toBeLessThan(view.bottom);
  });

  it('waits for a click after a press of the pointer', async () => {
    expect(fieldsOf(await pressed(1))).toEqual([]);
  });
});

describe('Engine: a text that is opened again', () => {
  it('opens with Enter, and Escape goes back to the note', async () => {
    const host = await shown();
    await selected(host);
    expect(key('Enter', { shiftKey: true }).defaultPrevented).toBe(false);
    expect(key('Enter').defaultPrevented).toBe(true);
    expect(field().value).toBe('Old');
    expect(field().selectionStart).toBe(3);
    // The field is there instead of the note.
    expect(drawnText(host)!.closest<SVGElement>('[role="img"]')!.style.visibility).toBe('hidden');
    expect(frameOf(host).hidden).toBe(true);
    type('New');
    key('Escape');
    expect(wordsOf(host)).toEqual(['New']);
    expect(notesOf(host)[0]).toMatchObject({ x: 100, y: 400 });
    expect(said(host)).toBe('written');
    expect(drawnText(host)!.textContent).toBe('New');
    expect(fieldsOf(host)).toEqual([]);
    expect(frameOf(host).hidden).toBe(false);
    expect(document.activeElement).toBe(frameOf(host));
    host.engine.notes.undo();
    expect(wordsOf(host)).toEqual(['Old']);
  });

  it('opens with a double click, also without the tool', async () => {
    const host = await shown();
    await selected(host);
    clickTwice(host, [110, 60]);
    expect(field().value).toBe('Old');
    type('New');
    field().blur();
    expect(wordsOf(host)).toEqual(['New']);
    clickTwice(host, [250, 200]);
    expect(fieldsOf(host)).toEqual([]);
  });

  it('ends with a click that opens no other field', async () => {
    const host = await opened();
    await selected(host);
    key('Enter');
    type('New');
    // As a press of the pointer does.
    host.scroller.addEventListener('pointerup', () => field().blur(), { once: true });
    click(host, [250, 200]);
    expect(wordsOf(host)).toEqual(['New']);
    expect(fieldsOf(host)).toEqual([]);
    click(host, [250, 200]);
    expect(fieldsOf(host)).toHaveLength(1);
  });

  it('changes nothing when the words are the same', async () => {
    const host = await shown();
    await selected(host);
    const [before] = notesOf(host);
    key('Enter');
    key('Escape');
    expect(notesOf(host)[0]).toBe(before);
    expect(said(host)).toBeNull();
    const shape = drawnText(host)!.closest<SVGElement>('[role="img"]')!;
    expect(shape.style.visibility).toBe('');
  });

  it('is deleted when nothing is left', async () => {
    const host = await shown();
    await selected(host);
    key('Enter');
    type(' ');
    key('Escape');
    expect(notesOf(host)).toEqual([]);
    expect(said(host)).toBe('noteDeleted');
    await host.until(() => expect(document.activeElement).toBe(host.scroller));
  });

  it('does not open a note of another kind', async () => {
    const host = await shown();
    const lines = [[100, 400, 200, 300]];
    const id = host.engine.notes.add({ ...NEW.drawing, page: 1, lines } as WjPdfNewNote);
    host.engine.notes.select(id);
    await host.until(() => expect(frameOf(host)).toBeTruthy());
    frameOf(host).focus();
    expect(key('Enter').defaultPrevented).toBe(false);
    expect(fieldsOf(host)).toEqual([]);
  });

  it('does not open a note that is not to change', async () => {
    const host = await shown();
    const id = await selected(host);
    host.engine.notes.changeLayer(notesOf(host)[0].layer, { access: 'locked' } as never);
    host.engine.notes.select(id);
    await host.until(() => expect(frameOf(host)).toBeTruthy());
    frameOf(host).focus();
    key('Enter');
    expect(fieldsOf(host)).toEqual([]);
  });

  it('keeps the words when the app changes the note, and when it goes out of sight', async () => {
    const host = await shown();
    const id = await selected(host);
    key('Enter');
    type('Mine');
    host.engine.notes.change(id, { text: 'Of the app', color: '#00ff00' });
    host.sync();
    expect(field().value).toBe('Mine');
    host.engine.goTo(40);
    await host.until(() => expect(host.host(1)?.querySelector('canvas')).toBeFalsy());
    expect(notesOf(host)[0]).toMatchObject({ text: 'Mine', color: '#00ff00' });
  });

  it('throws the words away when the app has replaced the notes', async () => {
    const host = await shown();
    await selected(host);
    key('Enter');
    type('Mine');
    host.engine.notes.apply(host.engine.notes.export());
    await host.until(() => expect(fieldsOf(host)).toEqual([]));
    expect(wordsOf(host)).toEqual(['Old']);
  });

  it('writes nothing in a layer that the app has closed and hidden', async () => {
    const host = await shown();
    await selected(host);
    key('Enter');
    type('Mine');
    const closed = { access: 'locked', visible: false } as const;
    host.engine.notes.changeLayer(notesOf(host)[0].layer, closed);
    await host.until(() => expect(fieldsOf(host)).toEqual([]));
    expect(wordsOf(host)).toEqual(['Old']);
  });

  it('throws the words away when the note is gone', async () => {
    const host = await shown();
    const id = await selected(host);
    key('Enter');
    type('Mine');
    host.engine.notes.remove(id);
    await host.until(() => expect(fieldsOf(host)).toEqual([]));
    expect(notesOf(host)).toEqual([]);
    expect(said(host)).toBeNull();
  });
});
