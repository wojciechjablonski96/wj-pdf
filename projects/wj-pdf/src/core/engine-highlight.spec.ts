import { addStyles, EngineHost } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';
import type { WjPdfHighlight, WjPdfNoteTool } from './note-types';

/** Three pages, with the text "Page 1" and so on. */
const SMALL = '/wj-test/small.pdf';
/** 500 pages of text. */
const MIXED = '/wj-test/mixed.pdf';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  document.getSelection()!.removeAllRanges();
  hosts.splice(0).forEach((host) => host.unmount());
});

const layerOf = (host: EngineHost, page: number) =>
  host.host(page)?.querySelector<HTMLElement>('.wj-pdf-text');

async function withText(host: EngineHost, page: number): Promise<void> {
  await host.until(() => expect(layerOf(host, page)?.querySelector('span')).toBeTruthy());
}

/** A document whose first two pages have their text. The window has room for them. */
async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.resize(1000, 2500);
  host.give({ src: SMALL, ...inputs });
  host.mount();
  await withText(host, 1);
  await withText(host, 2);
  return host;
}

const letters = (host: EngineHost, page: number) =>
  layerOf(host, page)!.querySelector('span')!.firstChild as Text;

function select(from: Node, start: number, to: Node, end: number): void {
  document.getSelection()!.setBaseAndExtent(from, start, to, end);
}

/** Selects the text of these pages. */
const selectPages = (host: EngineHost, first: number, last = first) =>
  select(letters(host, first), 0, letters(host, last), letters(host, last).length);

const highlights = (host: EngineHost) => host.engine.notes.notes() as readonly WjPdfHighlight[];
const words = (host: EngineHost) => highlights(host).map(({ page, text }) => [page, text]);
const said = (host: EngineHost) => host.engine.notes.said()?.what ?? null;

function fire(target: Element, type: 'mousedown' | 'mouseup', init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, detail: 1, ...init }));
}

/** A press and its end: the browser tells what was selected just before it in the meantime. */
function release(target: Element, init: MouseEventInit = {}): void {
  fire(target, 'mousedown', init);
  fire(target, 'mouseup', init);
}

const later = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Takes the tool, which highlights a first text: then it is ready. */
async function withTool(host: EngineHost): Promise<void> {
  selectPages(host, 2);
  host.engine.notes.tool.set('highlight');
  await host.until(() => expect(highlights(host)).toHaveLength(1));
  host.engine.notes.edit(() => host.engine.notes.remove(highlights(host)[0].id), { undo: false });
  document.getSelection()!.removeAllRanges();
}

describe('choosing the highlight', () => {
  it('highlights what is selected, on its words', async () => {
    const host = await opened();
    selectPages(host, 1);
    const box = layerOf(host, 1)!.querySelector('span')!.getBoundingClientRect();
    host.engine.notes.tool.set('highlight');
    await host.until(() => expect(words(host)).toEqual([[1, 'Page 1']]));
    const [{ quads, color, author }] = highlights(host);
    const { notes } = host.engine;
    const corner = notes.placeAt(box.left, box.top)!;
    const other = notes.placeAt(box.right, box.bottom)!;
    expect(quads).toHaveLength(1);
    const wanted = [corner.x, corner.y, other.x, corner.y, corner.x, other.y, other.x, other.y];
    quads[0].forEach((value, index) => expect(Math.abs(value - wanted[index])).toBeLessThan(1));
    expect(color).toBe('#ffdd57');
    expect(author).toBeUndefined();
    expect(said(host)).toBe('highlighted');
    // It is not selected, and the caret is at the end of the words.
    expect(notes.selected()).toBeNull();
    expect(document.getSelection()!.isCollapsed).toBe(true);
    expect(document.getSelection()!.focusNode).toBe(letters(host, 1));
    expect(notes.tool()).toBe('highlight');
  });

  it.each([90, 180, 270] as const)('finds the words of a page turned by %i', async (rotation) => {
    const [upright, turned] = [await opened(), await opened({ rotation })];
    for (const host of [upright, turned]) {
      selectPages(host, 1);
      host.engine.notes.tool.set('highlight');
      await host.until(() => expect(words(host)).toEqual([[1, 'Page 1']]));
    }
    const [wanted, found] = [upright, turned].map((host) => highlights(host)[0].quads[0]);
    found.forEach((value, index) => expect(Math.abs(value - wanted[index])).toBeLessThan(1));
  });

  it('makes a note for each page, and one step of the undo', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.author.set('Ada');
    selectPages(host, 1, 2);
    notes.tool.set('highlight');
    await host.until(() =>
      expect(words(host)).toEqual([
        [1, 'Page 1'],
        [2, 'Page 2'],
      ]),
    );
    expect(highlights(host).map(({ author }) => author)).toEqual(['Ada', 'Ada']);
    expect(notes.undo()).toBe(true);
    expect(highlights(host)).toEqual([]);
    expect(notes.canUndo()).toBe(false);
  });

  it('does nothing without a selection, or with one of the app', async () => {
    const host = await opened();
    await withTool(host);
    host.engine.notes.tool.set(null);
    host.sync();
    const before = host.engine.notes.said();
    const text = document.createElement('p');
    text.textContent = 'words of the app';
    document.body.append(text);
    select(text.firstChild!, 0, text.firstChild!, 5);
    host.engine.notes.tool.set('highlight');
    host.sync();
    await later();
    expect(highlights(host)).toEqual([]);
    expect(host.engine.notes.said()).toBe(before);
    expect(document.getSelection()!.toString()).toBe('words');
    text.remove();
  });

  it.each([42, ' ', 'a'.repeat(201)])('leaves out an author that is not a name', async (author) => {
    const host = await opened();
    host.engine.notes.author.set(author as string);
    selectPages(host, 1);
    host.engine.notes.tool.set('highlight');
    await host.until(() => expect(highlights(host)).toHaveLength(1));
    expect(highlights(host)[0].author).toBeUndefined();
  });

  it('shows the current layer, where it writes', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.addLayer({ id: 'mine', visible: false });
    notes.setCurrentLayer('mine');
    selectPages(host, 1);
    notes.tool.set('highlight');
    await host.until(() => expect(highlights(host)).toHaveLength(1));
    expect(notes.layers()).toMatchObject([{ id: 'mine', visible: true }]);
    expect(highlights(host)[0].layer).toBe('mine');
  });
});

describe('a selection with the highlight', () => {
  it('is highlighted when the pointer goes up, after the click', async () => {
    const host = await opened();
    await withTool(host);
    selectPages(host, 1);
    release(layerOf(host, 1)!);
    expect(highlights(host)).toEqual([]);
    await vi.waitFor(() => expect(words(host)).toEqual([[1, 'Page 1']]));
  });

  it('that was there before the press is left alone', async () => {
    const host = await opened();
    await withTool(host);
    selectPages(host, 1);
    await later();
    release(host.scroller);
    await later();
    expect(highlights(host)).toEqual([]);
    expect(document.getSelection()!.isCollapsed).toBe(false);
  });

  it('that goes on when the tool comes is highlighted at its end', async () => {
    const host = await opened();
    await withTool(host);
    host.engine.notes.tool.set(null);
    host.sync();
    const layer = layerOf(host, 1)!;
    layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }));
    select(letters(host, 1), 0, letters(host, 1), 2);
    host.engine.notes.tool.set('highlight');
    host.sync();
    await later();
    expect(highlights(host)).toEqual([]);
    selectPages(host, 1);
    layer.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true }));
    fire(layer, 'mouseup');
    await vi.waitFor(() => expect(words(host)).toEqual([[1, 'Page 1']]));
  });

  it('is left alone when the press is not of the text of the viewer', async () => {
    const host = await opened();
    await withTool(host);
    selectPages(host, 1);
    release(document.body);
    release(layerOf(host, 1)!, { button: 2 });
    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await later();
    expect(highlights(host)).toEqual([]);
  });

  it('takes the line in the place of the word, at the third click', async () => {
    const host = await opened();
    await withTool(host);
    const { notes } = host.engine;
    const text = letters(host, 1);
    select(text, 0, text, 4);
    release(layerOf(host, 1)!, { detail: 2 });
    await vi.waitFor(() => expect(words(host)).toEqual([[1, 'Page']]));
    selectPages(host, 1);
    release(layerOf(host, 1)!, { detail: 3 });
    await vi.waitFor(() => expect(words(host)).toEqual([[1, 'Page 1']]));
    notes.undo();
    expect(words(host)).toEqual([[1, 'Page']]);
  });

  it('leaves the word at a third click that is somewhere else', async () => {
    const host = await opened();
    await withTool(host);
    select(letters(host, 1), 0, letters(host, 1), 4);
    release(layerOf(host, 1)!, { detail: 2 });
    await vi.waitFor(() => expect(words(host)).toEqual([[1, 'Page']]));
    document.getSelection()!.removeAllRanges();
    release(layerOf(host, 2)!, { detail: 2 });
    await later();
    selectPages(host, 2);
    release(layerOf(host, 2)!, { detail: 3 });
    await vi.waitFor(() =>
      expect(words(host)).toEqual([
        [1, 'Page'],
        [2, 'Page 2'],
      ]),
    );
  });

  it('has no note for the blanks', async () => {
    const host = await opened();
    await withTool(host);
    const before = said(host);
    select(letters(host, 1), 4, letters(host, 1), 5);
    release(layerOf(host, 1)!);
    await later();
    expect(highlights(host)).toEqual([]);
    expect(said(host)).toBe(before);
  });

  it('with a page that is not ready stays, and the viewer says so', async () => {
    const host = await opened();
    await withTool(host);
    selectPages(host, 1, 2);
    layerOf(host, 2)!.classList.remove('wj-pdf-text');
    release(layerOf(host, 1)!);
    await vi.waitFor(() => expect(said(host)).toBe('notHighlighted'));
    expect(highlights(host)).toEqual([]);
    expect(document.getSelection()!.isCollapsed).toBe(false);
  });

  it('that goes out of the viewer is of all the pages up to the last one', async () => {
    const host = await opened({ src: MIXED });
    await withTool(host);
    const text = document.createElement('p');
    text.textContent = 'words of the app';
    host.scroller.after(text);
    select(letters(host, 1), 0, text.firstChild!, 5);
    release(layerOf(host, 1)!);
    await vi.waitFor(() => expect(said(host)).toBe('notHighlighted'));
    expect(highlights(host)).toEqual([]);
    text.remove();
  });

  it('of the whole document is highlighted when all of it is there', async () => {
    const host = await opened({ zoom: 0.5 });
    await withText(host, 3);
    await withTool(host);
    host.engine.selectAll();
    release(layerOf(host, 1)!);
    await vi.waitFor(() => expect(words(host).map(([page]) => page)).toEqual([1, 2, 3]));
  });

  it('over 50 pages is not highlighted: some have left', async () => {
    const host = await opened({ src: MIXED });
    await withTool(host);
    const start = letters(host, 1);
    document.getSelection()!.collapse(start, 0);
    await later();
    host.engine.goTo(60);
    await withText(host, 60);
    fire(layerOf(host, 60)!, 'mousedown');
    document.getSelection()!.extend(letters(host, 60), 1);
    await later();
    await host.until(() => expect(host.host(40)).toBeDefined());
    fire(layerOf(host, 60)!, 'mouseup');
    await vi.waitFor(() => expect(said(host)).toBe('notHighlighted'));
    expect(highlights(host)).toEqual([]);
  });

  it('is of no page when there is no room for all of its notes', async () => {
    const host = await opened();
    await withTool(host);
    const { notes } = host.engine;
    const layer = { id: 'full', name: 'Full', visible: false, access: 'fixed' };
    const now = new Date(0).toISOString();
    const full = Array.from({ length: 19_999 }, (_, index) => ({
      ...{ ...NEW.text, id: `n${index}`, layer: 'full', created: now, changed: now },
      ...{ color: '#000000', size: 14, rotation: 0 },
    }));
    notes.apply({ ...notes.export(), layers: [layer], notes: full });
    expect(notes.notes()).toHaveLength(19_999);
    selectPages(host, 1, 2);
    release(layerOf(host, 1)!);
    await vi.waitFor(() => expect(said(host)).toBe('notHighlighted'));
    // Nothing of it stays, not even a new layer or a step of the undo.
    expect(notes.notes()).toHaveLength(19_999);
    expect(notes.layers().map(({ id }) => id)).toEqual(['full']);
    expect([notes.canUndo(), notes.unsaved()]).toEqual([false, false]);
  });
});

describe('the tool', () => {
  it('ends with Escape, after the selected note', async () => {
    const host = await opened();
    await withTool(host);
    const { notes } = host.engine;
    notes.add({ ...NEW.text, id: 'a' });
    notes.select('a');
    const press = () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      host.scroller.dispatchEvent(event);
      return [event.defaultPrevented, notes.selected(), notes.tool()];
    };
    expect(press()).toEqual([true, null, 'highlight']);
    expect(press()).toEqual([true, null, null]);
    expect(press()).toEqual([false, null, null]);
    host.sync();
    selectPages(host, 1);
    release(layerOf(host, 1)!);
    await later();
    expect(notes.notes()).toHaveLength(1);
  });

  it('ends with the viewer', async () => {
    const host = await opened();
    await withTool(host);
    const add = vi.spyOn(host.engine.notes, 'addAll');
    const layer = layerOf(host, 1)!;
    selectPages(host, 1);
    release(layer);
    hosts.splice(0).forEach((each) => each.unmount());
    await later();
    expect(add).not.toHaveBeenCalled();
  });

  it.each(['pencil', 'toString', undefined, ['highlight']])(
    'is none when it is %j, and Escape is not for it',
    async (name) => {
      const host = await opened();
      await withTool(host);
      host.engine.notes.tool.set(name as WjPdfNoteTool);
      host.sync();
      selectPages(host, 1);
      release(layerOf(host, 1)!);
      await later();
      expect(highlights(host)).toEqual([]);
      const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      host.scroller.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    },
  );

  it('is none with another document, and the author stays', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.tool.set('highlight');
    notes.author.set('Ada');
    host.give({ src: MIXED });
    await withText(host, 1);
    expect(notes.tool()).toBeNull();
    expect(notes.author()).toBe('Ada');
  });
});
