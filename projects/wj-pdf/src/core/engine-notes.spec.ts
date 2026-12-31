import { NEW } from '../../testing/note-samples';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { closeFiles, notesIn, openFile } from '../../testing/open-file';
import { emptyPages } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';
import type { WjPdfNewNote } from './note-types';

const hosts: EngineHost[] = [];
const warned = vi.fn<(message: string) => void>();
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  warned.mockReset();
  vi.restoreAllMocks();
});

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost(undefined, warned);
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', ...inputs });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
  });
  return host;
}

const names = (host: EngineHost, page = 1) =>
  [...(host.host(page)?.querySelectorAll('.wj-pdf-notes [role="img"]') ?? [])].map((note) =>
    note.getAttribute('aria-label'),
  );
const text = (words: string, more: object = {}) =>
  ({ ...NEW.text, x: 100, y: 400, text: words, ...more }) as WjPdfNewNote;

describe('the notes over the pages', () => {
  it('are there when a page is near, in the order of the layers', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.addLayer({ id: 'high' });
    notes.addLayer({ id: 'low' });
    notes.moveLayer('high', 1);
    notes.add(text('over', { layer: 'high' }));
    notes.add(text('under', { layer: 'low' }));
    notes.add(text('far', { layer: 'low', page: 30 }));
    await host.until(() => expect(names(host)).toEqual(['text, under', 'text, over']));
    host.engine.goTo(30);
    await host.until(() => expect(names(host, 30)).toEqual(['text, far']));
    expect(host.host(1)).toBeUndefined();
    host.engine.goTo(1);
    await host.until(() => expect(names(host)).toHaveLength(2));
  });

  it('come and go with their layer, with the undo, and with the document', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.addLayer({ id: 'a' });
    const id = notes.add(text('one', { layer: 'a' }))!;
    await host.until(() => expect(names(host)).toEqual(['text, one']));
    notes.changeLayer('a', { visible: false });
    await host.until(() => expect(names(host)).toEqual([]));
    notes.changeLayer('a', { visible: true });
    notes.change(id, { text: 'two' });
    await host.until(() => expect(names(host)).toEqual(['text, two']));
    notes.undo();
    await host.until(() => expect(names(host)).toEqual(['text, one']));
    host.give({ src: '/wj-test/three.pdf' });
    await host.until(() => expect(host.engine.pageCount()).toBe(3));
    await host.until(() => expect(host.host(1)?.querySelector('canvas')).toBeTruthy());
    expect(names(host)).toEqual([]);
  });

  it('a change on a page writes nothing on the others', async () => {
    const host = await opened({ zoom: 0.2 });
    const { notes } = host.engine;
    notes.add(text('first'));
    notes.add(text('second', { page: 2 }));
    await host.until(() => expect(names(host, 2)).toEqual(['text, second']));
    await host.until(() => expect(names(host, 1)).toEqual(['text, first']));
    const observer = new MutationObserver(() => undefined);
    // All the page: its drawing and its text are there already.
    await host.until(() => expect(host.host(1)?.querySelector('canvas')).toBeTruthy());
    await frames(5);
    observer.observe(host.host(1)!, { childList: true, subtree: true, attributes: true });
    notes.add(text('third', { page: 2 }));
    await host.until(() => expect(names(host, 2)).toHaveLength(2));
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });

  it('a page kept only by the selection has none', async () => {
    const host = await opened({ src: '/wj-test/mixed.pdf' });
    host.engine.notes.add(text('one'));
    await host.until(() => expect(names(host)).toHaveLength(1));
    await host.until(() =>
      expect(host.host(1)?.querySelector('.wj-pdf-text')?.textContent).toBeTruthy(),
    );
    const range = document.createRange();
    range.selectNodeContents(host.host(1)!.querySelector('.wj-pdf-text')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    await frames(3);
    host.engine.goTo(40);
    await host.until(() => expect(host.host(40)?.querySelector('canvas')).toBeTruthy());
    expect(host.host(1)).toBeDefined();
    expect(names(host)).toEqual([]);
    getSelection()!.removeAllRanges();
  });

  it('take no pointer, and leave the text over them', async () => {
    const host = await opened();
    host.engine.notes.add({
      ...NEW.highlight,
      quads: [[0, 842, 595, 842, 0, 0, 595, 0]],
    } as WjPdfNewNote);
    await host.until(() => expect(names(host)).toHaveLength(1));
    const [layer, words] = ['.wj-pdf-notes', '.wj-pdf-text'].map((name) =>
      host.host(1)!.querySelector(name)!,
    );
    expect(getComputedStyle(layer).pointerEvents).toBe('none');
    expect(getComputedStyle(layer).mixBlendMode).toBe('multiply');
    host.engine.notes.add({ kind: 'text', page: 1, x: 100, y: 100, text: 'ink' });
    await host.until(() => expect(names(host)).toHaveLength(2));
    const others = host.host(1)!.querySelector('.wj-pdf-notes:not(.wj-pdf-highlights)')!;
    expect(getComputedStyle(others).mixBlendMode).toBe('normal');
    expect(Number(getComputedStyle(words).zIndex)).toBeGreaterThan(
      Number(getComputedStyle(layer).zIndex),
    );
  });
});

describe('goTo', () => {
  /** How far the middle of the only note of a page is from that of the window. */
  const fromMiddle = (host: EngineHost, page: number) => {
    const note = host.host(page)!.querySelector('.wj-pdf-notes [role="img"]')!;
    const [a, b] = [note, host.scroller].map((element) => element.getBoundingClientRect());
    return Math.abs(a.top + a.height / 2 - b.top - b.height / 2);
  };

  it('brings a note of a page far away to the middle of the window', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(text('far', { page: 30, y: 200 }))!;
    expect(notes.goTo(id)).toBe(true);
    await host.until(() => expect(names(host, 30)).toEqual(['text, far']));
    await host.until(() => expect(fromMiddle(host, 30)).toBeLessThan(10));
  });

  it.each([90, 180, 270] as const)('knows a page that is turned by %i', async (rotation) => {
    const host = await opened({ rotation });
    const { notes } = host.engine;
    const id = notes.add(text('far', { page: 30, x: 400, y: 120 }))!;
    notes.goTo(id);
    await host.until(() => expect(names(host, 30)).toHaveLength(1));
    await host.until(() => expect(fromMiddle(host, 30)).toBeLessThan(10));
  });

  it('brings one from the side of a page that is wider than the window', async () => {
    const host = await opened({ zoom: 3 });
    const { notes } = host.engine;
    const id = notes.add(text('aside', { page: 2, x: 540 }))!;
    notes.goTo(id);
    await host.until(() => expect(host.scroller.scrollLeft).toBeGreaterThan(0));
    await host.until(() => expect(names(host, 2)).toHaveLength(1));
  });

  it('goes to the page when the page does not come', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(text('far', { page: 30 }))!;
    vi.spyOn(documentOf(host), 'getPage').mockRejectedValue(new Error('lost'));
    notes.goTo(id);
    await host.until(() =>
      expect(host.engine.pages().some(({ index }) => index === 29)).toBe(true),
    );
  });

  it('refuses a note that is hidden, or not there', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.addLayer({ id: 'a', visible: false });
    const id = notes.add(text('far', { layer: 'a', page: 30 }))!;
    expect(notes.goTo(id)).toBe(false);
    expect(notes.goTo('nobody')).toBe(false);
    await frames(3);
    host.sync();
    expect(host.scroller.scrollTop).toBe(0);
  });
});

function documentOf(host: EngineHost) {
  return (
    host.engine as unknown as { document: () => { getPage: (page: number) => Promise<unknown> } }
  ).document();
}

describe('placeAt', () => {
  /** The point of the window at these parts of a page. */
  function pointOf(host: EngineHost, page: number, right: number, down: number) {
    const { left, top, width, height } = host.host(page)!.getBoundingClientRect();
    return [left + right * width, top + down * height] as const;
  }

  it.each([
    [0, 0, 60, 720],
    [90, 90, 60, 80],
    [180, 180, 540, 80],
    [270, 270, 540, 720],
  ] as const)(
    'gives the place of the file on a page turned by %i',
    async (rotation, turn, x, y) => {
      const host = await opened({ src: emptyPages([[600, 800]]), rotation, zoom: 0.5 });
      expect(host.engine.notes.placeAt(...pointOf(host, 1, 0.1, 0.1))).toEqual({
        page: 1,
        x: expect.closeTo(x, 0),
        y: expect.closeTo(y, 0),
        rotation: turn,
      });
    },
  );

  it('counts the corner, the unit and the turn of the file', async () => {
    const more = '/Rotate 90/CropBox[100 200 500 700]/UserUnit 2';
    const host = await opened({ src: emptyPages([[600, 800]], more), zoom: 0.4 });
    const place = host.engine.notes.placeAt(...pointOf(host, 1, 0.25, 0.1))!;
    expect(place).toEqual({
      page: 1,
      x: expect.closeTo(140, 0),
      y: expect.closeTo(325, 0),
      rotation: 90,
    });
  });

  it('a text added there begins at the point, upright for who looks', async () => {
    const host = await opened({ rotation: 90 });
    const { notes } = host.engine;
    const point = pointOf(host, 1, 0.5, 0.25);
    notes.add({ kind: 'text', text: 'here', ...notes.placeAt(...point)! });
    await host.until(() => expect(names(host)).toHaveLength(1));
    const element = host.host(1)!.querySelector<SVGTextElement>('.wj-pdf-notes text')!;
    const matrix = element.getScreenCTM()!;
    expect(matrix.e).toBeCloseTo(point[0], 0);
    expect(matrix.f).toBeCloseTo(point[1], 0);
    expect(matrix.a).toBeGreaterThan(0);
    expect(matrix.b).toBeCloseTo(0, 5);
  });

  it('is null where there is no page', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const { left, top, bottom } = host.scroller.getBoundingClientRect();
    expect(notes.placeAt(left + 2, top + 100)).toBeNull();
    expect(notes.placeAt(...pointOf(host, 1, 0.5, 0.1))).not.toBeNull();
    // On the page, under the edge of the window.
    expect(notes.placeAt(pointOf(host, 1, 0.5, 0)[0], bottom + 20)).toBeNull();
    expect(notes.placeAt(Number.NaN, 100)).toBeNull();
    // On the edge of the viewer, where a scrollbar is too, with a page under it.
    const [x, y] = pointOf(host, 1, 0.5, 0.1);
    host.scroller.style.borderTop = `${y - top + 10}px solid`;
    host.scroller.scrollTop = y - top + 10;
    const under = host.host(1)!.getBoundingClientRect();
    expect([under.top < y, under.bottom > y]).toEqual([true, true]);
    expect(notes.placeAt(x, y)).toBeNull();
    host.scroller.style.borderTop = '';
    host.give({ src: null });
    host.sync();
    expect(notes.placeAt(left + 500, top + 100)).toBeNull();
  });

  it('is null on a page that has not arrived', async () => {
    const host = await opened();
    vi.spyOn(documentOf(host), 'getPage').mockReturnValue(new Promise(() => undefined));
    host.engine.goTo(30);
    await host.until(() => expect(host.host(30)).toBeDefined());
    host.sync();
    expect(host.engine.notes.placeAt(...pointOf(host, 30, 0.5, 0.2))).toBeNull();
  });
});

describe('the file with the notes', () => {
  afterEach(closeFiles);

  /** The words of the notes on the first page of this file. */
  async function wordsIn(data: Uint8Array | null): Promise<string[]> {
    const notes = await notesIn((await openFile(data!)).document);
    return notes.map(({ contentsObj }) => contentsObj.str);
  }

  it('has those that are shown, or those of the layers that the app wants', async () => {
    const { notes } = (await opened()).engine;
    notes.addLayer({ id: 'shown' });
    notes.addLayer({ id: 'hidden', visible: false });
    notes.add(text('one', { layer: 'shown' }));
    notes.add(text('two', { layer: 'hidden' }));
    expect(await wordsIn(await notes.toPdf())).toEqual(['one']);
    expect(await wordsIn(await notes.toPdf({ layers: ['hidden'] }))).toEqual(['two']);
  });

  it('has the notes of the moment when it was asked', async () => {
    const { notes } = (await opened()).engine;
    notes.add(text('early'));
    const data = notes.toPdf();
    notes.add(text('late'));
    expect(await wordsIn(await data)).toEqual(['early']);
  });

  it('is the file as it is without notes, and nothing without a document', async () => {
    const host = await opened();
    const { engine } = host;
    expect(await engine.notes.toPdf()).toEqual(await engine.getData());
    host.give({ src: null });
    await host.until(() => expect(engine.status()).toBe('idle'));
    expect(await engine.notes.toPdf()).toBeNull();
  });

  it('is downloaded when the app wants it, and only when a note is shown', async () => {
    const { engine } = await opened();
    const saved: Blob[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved.push(blob as Blob);
      return 'blob:test';
    });
    const { length } = (await engine.getData())!;
    const toPdf = vi.spyOn(engine.notes, 'toPdf');
    engine.notes.addLayer({ id: 'one' });
    engine.notes.add(text('one', { layer: 'one' }));
    expect(await engine.download('a.pdf')).toBe(true);
    engine.notes.changeLayer('one', { visible: false });
    expect(await engine.download('a.pdf', { notes: true })).toBe(true);
    expect(toPdf).not.toHaveBeenCalled();
    engine.notes.changeLayer('one', { visible: true });
    expect(await engine.download('a.pdf', { notes: true })).toBe(true);
    expect(saved.map(({ size }) => size > length)).toEqual([false, false, true]);
  });
});
