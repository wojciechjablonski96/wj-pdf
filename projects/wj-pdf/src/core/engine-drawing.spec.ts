import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';
import type { WjPdfDrawing, WjPdfNewNote } from './note-types';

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

/** 50 pages of 600 by 450 points, with the tool. At this zoom a pixel is a point of the file. */
async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', zoom: 0.75, ...inputs });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
    expect(host.host(2)?.querySelector('canvas')).toBeTruthy();
  });
  host.engine.notes.tool.set('drawing');
  await host.until(() => expect(host.scroller.classList).toContain('wj-pdf-drawing'));
  return host;
}

const notesOf = (host: EngineHost) => host.engine.notes.notes() as readonly WjPdfDrawing[];
const linesOf = (host: EngineHost) => notesOf(host).map(({ lines }) => lines);
const seen = (host: EngineHost) => [...host.scroller.querySelectorAll('.wj-pdf-line')];
const drawn = (host: EngineHost) => host.scroller.querySelectorAll('.wj-pdf-notes [role="img"]');
const said = (host: EngineHost) => host.engine.notes.said()?.what ?? null;

type At = readonly [x: number, y: number];

/** At this many pixels from the corner of a page. Returns the event. */
function point(
  target: Element,
  type: string,
  [x, y]: At = [0, 0],
  init: PointerEventInit = {},
): PointerEvent {
  const { left, top } = target.getBoundingClientRect();
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'mouse',
    buttons: type === 'pointermove' ? 1 : 0,
    clientX: left + x,
    clientY: top + y,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

/** The pointer goes down at the first place, and through the others. */
function begin(host: EngineHost, places: readonly At[], page = 1, init: PointerEventInit = {}) {
  const [first, ...others] = places;
  point(host.host(page)!, 'pointerdown', first, init);
  others.forEach((place) => point(host.host(page)!, 'pointermove', place, init));
}

function draw(host: EngineHost, places: readonly At[], page = 1, init: PointerEventInit = {}) {
  begin(host, places, page, init);
  point(host.host(page)!, 'pointerup', places.at(-1), init);
}

const LINE: readonly At[] = [
  [100, 50],
  [200, 50],
  [200, 150],
];
/** The same in the file. */
const PLACES = [100, 400, 200, 400, 200, 300];
const DOT: readonly At[] = [[10, 10]];

function key(target: Element, name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('a line', () => {
  it('is seen while the pointer goes, and then is a note', async () => {
    const host = await opened();
    begin(host, LINE);
    expect(notesOf(host)).toEqual([]);
    const line = seen(host)[0].querySelector('polyline')!;
    expect(line.points.numberOfItems).toBe(4);
    expect(getComputedStyle(line).stroke).toBe('rgb(224, 49, 49)');
    // A thickness of 2 points.
    expect(Number.parseFloat(getComputedStyle(line).strokeWidth)).toBeCloseTo(2, 1);

    point(host.host(1)!, 'pointerup', LINE.at(-1));
    expect(linesOf(host)).toEqual([[PLACES]]);
    expect(notesOf(host)[0]).toMatchObject({ kind: 'drawing', page: 1, color: '#e03131' });
    // It stays until the note is on the page.
    expect(seen(host)).toHaveLength(1);
    await host.until(() => expect(drawn(host)).toHaveLength(1));
    expect(seen(host)).toHaveLength(0);
    expect(host.engine.notes.selected()).toBeNull();
    expect(host.engine.notes.tool()).toBe('drawing');
  });

  it('is a dot when the pointer does not move', async () => {
    const host = await opened();
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[[10, 440]]]);
  });

  it('has no more points than it needs', async () => {
    const host = await opened();
    draw(
      host,
      Array.from({ length: 200 }, (_, at): At => [100 + at, 100]),
    );
    expect(linesOf(host)).toEqual([[[100, 350, 299, 350]]]);
  });

  it('has the points that the browser gives together', async () => {
    const host = await opened();
    const { left, top } = host.host(1)!.getBoundingClientRect();
    const between = new PointerEvent('pointermove', { clientX: left + 150, clientY: top + 120 });
    vi.spyOn(PointerEvent.prototype, 'getCoalescedEvents').mockReturnValue([between]);
    draw(host, LINE);
    expect(linesOf(host)).toEqual([[[100, 400, 150, 330, 200, 300]]]);
  });

  it('goes along the edge when the pointer leaves the page', async () => {
    const host = await opened();
    draw(host, [
      [500, 100],
      [900, 100],
      [900, 200],
    ]);
    expect(linesOf(host)).toEqual([[[500, 350, 600, 350, 600, 250]]]);
  });

  it.each([
    [90, [50, 100, 50, 200, 150, 200]],
    [180, [500, 50, 400, 50, 400, 150]],
    [270, [550, 350, 550, 250, 450, 250]],
  ] as const)('is where it is seen on pages turned by %i', async (rotation, places) => {
    const host = await opened({ rotation });
    draw(host, LINE);
    expect(linesOf(host)).toEqual([[places]]);
  });

  it('stays under the pointer when the zoom changes meanwhile', async () => {
    const host = await opened();
    begin(host, LINE.slice(0, 2));
    host.give({ zoom: 1.5 });
    host.sync();
    point(host.host(1)!, 'pointermove', [400, 300]);
    point(host.host(1)!, 'pointerup', [400, 300]);
    expect(linesOf(host)).toEqual([[PLACES]]);
  });

  it('ends where the pointer was, when a menu hides its end', async () => {
    const host = await opened();
    begin(host, LINE);
    point(host.host(1)!, 'pointermove', [500, 400], { buttons: 0 });
    expect(linesOf(host)).toEqual([[PLACES]]);
    begin(host, LINE);
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[PLACES, PLACES, [10, 440]]]);
  });

  it('has the author, and shows the layer where it goes', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.author.set('Ada');
    draw(host, LINE);
    expect(notesOf(host)[0].author).toBe('Ada');
    notes.changeLayer(notes.currentLayer()!, { visible: false });
    draw(host, LINE);
    expect(notes.layers()[0].visible).toBe(true);
    expect(linesOf(host)).toEqual([[PLACES, PLACES]]);
  });

  it('that has no room is taken away, and the reader is told', async () => {
    const host = await opened();
    vi.spyOn(host.engine.notes, 'addAll').mockReturnValue(null);
    draw(host, LINE);
    expect(seen(host)).toHaveLength(0);
    expect(said(host)).toBe('notDrawn');
  });

  it('is not left on the page when its note goes away at once', async () => {
    const host = await opened();
    draw(host, LINE);
    host.engine.notes.undo();
    host.sync();
    expect(seen(host)).toHaveLength(0);
    expect(notesOf(host)).toEqual([]);
  });

  it('is not left there either when its note had another line', async () => {
    const host = await opened();
    draw(host, LINE);
    await host.until(() => expect(drawn(host)).toHaveLength(1));
    draw(host, DOT);
    host.engine.notes.undo();
    host.sync();
    expect(seen(host)).toHaveLength(0);
    expect(linesOf(host)).toEqual([[PLACES]]);
  });
});

describe('the next line', () => {
  it('is added to the note, one step of the undo each', async () => {
    const host = await opened();
    draw(host, LINE);
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[PLACES, [10, 440]]]);
    host.engine.notes.undo();
    expect(linesOf(host)).toEqual([[PLACES]]);
    // The reader draws again what they have undone.
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[PLACES, [10, 440]]]);
    host.engine.notes.undo();
    host.engine.notes.undo();
    expect(notesOf(host)).toEqual([]);
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[[10, 440]]]);
  });

  const changes: Record<string, (host: EngineHost) => void> = {
    'the style': ({ engine: { notes } }) =>
      notes.style.update((style) => ({
        ...style,
        drawing: { color: '#000000', opacity: 1, thickness: 4 },
      })),
    'the author': ({ engine: { notes } }) => notes.author.set('Ada'),
    'the current layer': ({ engine: { notes } }) => notes.setCurrentLayer(notes.addLayer()),
    'the note': (host) =>
      host.engine.notes.change(notesOf(host)[0].id, { comment: 'From the app' }),
  };
  it.each(Object.keys(changes))('is in another note after a change of %s', async (name) => {
    const host = await opened();
    draw(host, LINE);
    changes[name](host);
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[PLACES], [[10, 440]]]);
  });

  it('is in another note on another page, and after the tool was put down', async () => {
    const host = await opened();
    draw(host, DOT);
    draw(host, DOT, 2);
    expect(notesOf(host).map(({ page }) => page)).toEqual([1, 2]);
    host.engine.notes.tool.set(null);
    host.sync();
    expect(host.scroller.classList).not.toContain('wj-pdf-drawing');
    draw(host, DOT, 2);
    expect(notesOf(host)).toHaveLength(2);
    host.engine.notes.tool.set('drawing');
    await host.until(() => expect(host.scroller.classList).toContain('wj-pdf-drawing'));
    draw(host, DOT, 2);
    expect(notesOf(host)).toHaveLength(3);
  });

  it('is in another note when that one is long', async () => {
    const host = await opened();
    draw(host, LINE);
    const { notes } = host.engine;
    const change = notes.change.bind(notes);
    const long = Array.from({ length: 20_000 }, (_, at) => at % 400);
    vi.spyOn(notes, 'change').mockImplementationOnce((id) => change(id, { lines: [long] }));
    draw(host, DOT);
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[long], [[10, 440]]]);
  });

  it('is in another note when that one is full', async () => {
    const host = await opened();
    draw(host, LINE);
    vi.spyOn(host.engine.notes, 'change').mockReturnValue(false);
    draw(host, DOT);
    expect(linesOf(host)).toEqual([[PLACES], [[10, 440]]]);
  });
});

describe('a line that is thrown away', () => {
  const ends: Record<string, (host: EngineHost) => void> = {
    Escape: (host) => expect(key(host.scroller, 'Escape').defaultPrevented).toBe(true),
    'a pointer that the browser takes': (host) => point(host.host(1)!, 'pointercancel'),
    'a capture that ends': (host) => point(host.host(1)!, 'lostpointercapture'),
    'a second finger': (host) =>
      point(host.host(1)!, 'pointerdown', [5, 5], { pointerId: 2, isPrimary: false }),
    'an apply()': (host) => {
      const { notes } = host.engine;
      notes.addLayer({ id: 'mine' });
      notes.apply(notes.export());
    },
    'another turn of the pages': (host) => {
      host.give({ rotation: 90 });
      host.sync();
    },
    'another document': (host) => {
      host.give({ src: '/wj-test/three.pdf' });
      host.sync();
    },
    'the end of the tool': (host) => {
      host.engine.notes.tool.set(null);
      host.sync();
    },
  };
  it.each(Object.keys(ends))('by %s', async (name) => {
    const host = await opened();
    begin(host, LINE);
    const page = host.host(1)!;
    ends[name](host);
    point(page, 'pointermove', [300, 300]);
    point(page, 'pointerup', [300, 300]);
    expect(notesOf(host)).toEqual([]);
    expect(seen(host)).toHaveLength(0);
    expect(said(host)).toBeNull();
  });

  it.each(['an apply()', 'another turn of the pages'])(
    'by %s, also when the pointer stands still',
    async (name) => {
      const host = await opened();
      begin(host, LINE);
      host.sync();
      expect(seen(host)).toHaveLength(1);
      ends[name](host);
      host.sync();
      expect(seen(host)).toHaveLength(0);
    },
  );

  it('leaves the tool, which goes away with the next Escape', async () => {
    const host = await opened();
    begin(host, LINE);
    key(host.scroller, 'Escape');
    expect(host.engine.notes.tool()).toBe('drawing');
    key(host.scroller, 'Escape');
    expect(host.engine.notes.tool()).toBeNull();
  });
});

describe('the pen and the hand', () => {
  const pen = { pointerId: 7, pointerType: 'pen' };
  const hand = { pointerId: 2, pointerType: 'touch' };

  it('the pen goes on with the hand on the screen', async () => {
    const host = await opened();
    begin(host, LINE, 1, pen);
    draw(host, DOT, 1, hand);
    point(host.host(1)!, 'pointerup', LINE.at(-1), pen);
    expect(linesOf(host)).toEqual([[PLACES]]);
  });

  it('the pen draws also when the hand is there before', async () => {
    const host = await opened();
    begin(host, DOT, 1, hand);
    draw(host, LINE, 1, pen);
    point(host.host(1)!, 'pointerup', DOT[0], hand);
    expect(linesOf(host)).toEqual([[PLACES]]);
  });
});

describe('a press', () => {
  it.each([
    ['of another button', { button: 2 }],
    ['of a second finger', { isPrimary: false }],
  ])('%s draws nothing', async (_, init) => {
    const host = await opened();
    draw(host, LINE, 1, init);
    expect(notesOf(host)).toEqual([]);
  });

  it('out of the pages draws nothing', async () => {
    const host = await opened();
    point(host.scroller, 'pointerdown');
    point(host.scroller, 'pointerup');
    expect(notesOf(host)).toEqual([]);
  });

  it('selects no text, opens no menu, and its click selects no note', async () => {
    const host = await opened();
    const page = host.host(1)!;
    const mouse = (type: string, detail = 1) => {
      const { left, top } = page.getBoundingClientRect();
      const place = { clientX: left + 150, clientY: top + 50 };
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail, ...place });
      page.dispatchEvent(event);
      return event.defaultPrevented;
    };
    begin(host, LINE);
    expect(mouse('mousedown')).toBe(true);
    expect(mouse('contextmenu')).toBe(true);
    point(page, 'pointerup', LINE.at(-1));
    await host.until(() => expect(drawn(host)).toHaveLength(1));
    expect(document.activeElement).toBe(host.scroller);
    // A click of the keyboard is not of the pen.
    expect(mouse('click', 0)).toBe(false);
    host.engine.notes.select(null);
    expect(mouse('click')).toBe(true);
    expect(host.engine.notes.selected()).toBeNull();
    expect(mouse('contextmenu')).toBe(false);
  });

  it('on the frame of a note is of the note, and elsewhere leaves it', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const place = { page: 1, x: 300, y: 100, width: 80, height: 80 };
    notes.add({ ...NEW.picture, ...place, id: 'a' } as WjPdfNewNote);
    notes.select('a');
    const frame = () => host.scroller.querySelector('.wj-pdf-note-frame');
    await host.until(() => expect(frame()).toBeTruthy());
    point(frame()!, 'pointerdown', [5, 5]);
    expect(seen(host)).toHaveLength(0);
    point(frame()!, 'pointerup', [5, 5]);
    expect(notes.selected()).toBe('a');
    draw(host, DOT);
    expect(notes.selected()).toBeNull();
    expect(notesOf(host)).toHaveLength(2);
  });

  it('on a page that has not arrived draws nothing', async () => {
    const host = await opened();
    host.engine.goTo(40);
    await host.until(() => expect(host.host(40)).toBeTruthy());
    expect(host.host(40)!.querySelector('canvas')).toBeNull();
    draw(host, LINE, 40);
    expect(notesOf(host)).toEqual([]);
    expect(seen(host)).toHaveLength(0);
  });

  it('on a page without a size draws nothing', async () => {
    const host = await opened();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect());
    draw(host, LINE);
    expect(notesOf(host)).toEqual([]);
    await frames(1);
    expect(seen(host)).toHaveLength(0);
  });
});
