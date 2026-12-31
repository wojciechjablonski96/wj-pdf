import type { PDFPageProxy } from 'pdfjs-dist';

import { NEW, savedNote } from '../../testing/note-samples';
import { openPage } from '../../testing/open-page';
import { emptyPages } from '../../testing/raw-pdf';
import type { WjPdfNote } from './note-types';
import { MAX_PAGE_LINES, MAX_PAGE_PIXELS, NotesView, type NotesViewOptions } from './notes-view';
import { pageSize, pageViewport } from './page-viewport';
import type { WjPdfRotation } from './rotation';
import { signal } from './signals';
import { resolveViewerTexts } from './texts';

/** Nobody selects a note here. */
const OPTIONS: NotesViewOptions = {
  kindName: (kind) => `A ${kind}`,
  texts: resolveViewerTexts,
  turn: signal<WjPdfRotation>(0),
  picked: signal(null),
  actions: {
    origin: signal(null),
    colors: signal({}),
    layers: signal([]),
    change: vi.fn(),
    changeMore: vi.fn(),
    remove: vi.fn(),
    say: vi.fn(),
  },
  frameRemoved: vi.fn(),
  drawnEarly: vi.fn(),
};
const closes: (() => void)[] = [];
let sheet: HTMLElement;

beforeEach(() => {
  sheet = document.body.appendChild(document.createElement('div'));
  sheet.style.position = 'relative';
});

afterEach(() => {
  sheet.remove();
  closes.splice(0).forEach((close) => close());
});

/** The notes over a page of 600 by 800 points, in a sheet of its size at a zoom of 1. */
async function viewOn(
  more = '',
  options = OPTIONS,
): Promise<{ view: NotesView; page: PDFPageProxy }> {
  const { page, close } = await openPage(emptyPages([[600, 800]], more));
  closes.push(close);
  const { width, height } = pageSize(page);
  sheet.style.width = `${width}px`;
  sheet.style.height = `${height}px`;
  const view = new NotesView(sheet, page, options);
  return { view, page };
}

const note = (kind: keyof typeof NEW, members: object = {}) =>
  savedNote(kind, members) as WjPdfNote;
const roots = () => [...sheet.querySelectorAll<SVGSVGElement>('.wj-pdf-notes')];
const shown = () => [...sheet.querySelectorAll<SVGGraphicsElement>('[role="img"]')];
const names = () => shown().map((element) => element.getAttribute('aria-label'));

/** Where a place of the file is on the sheet, as pdf.js says it, and as an element has it. */
function placesOf(page: PDFPageProxy, element: SVGGraphicsElement, x: number, y: number) {
  const matrix = element.getScreenCTM()!;
  const seen = new DOMPoint(x, y).matrixTransform(matrix);
  const { left, top } = sheet.getBoundingClientRect();
  return {
    ours: [seen.x - left, seen.y - top],
    theirs: pageViewport(page, 1).convertToViewportPoint(x, y),
  };
}

it('a handle sizes the note as the reader sees it, whatever the page has', async () => {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue();
  const picture = note('picture', { x: 200, y: 300, width: 80, height: 80 });
  const change = vi.fn(() => false);
  const { view, page } = await viewOn('/Rotate 90/CropBox[100 200 500 700]/UserUnit 2', {
    ...OPTIONS,
    picked: signal({ note: picture, isOpen: true }),
    actions: { ...OPTIONS.actions, change },
  });
  view.update([picture]);
  const { left, top } = sheet.getBoundingClientRect();
  const send = (target: Element, type: string, x: number, y: number) => {
    const [across, down] = pageViewport(page, 1).convertToViewportPoint(x, y);
    const place = { clientX: left + across, clientY: top + down };
    const common = { bubbles: true, isPrimary: true, pointerId: 1, buttons: 1 };
    target.dispatchEvent(new PointerEvent(type, { ...common, ...place }));
  };
  const frame = sheet.querySelector('.wj-pdf-note-frame')!;
  // At the bottom right for the reader: the page is turned.
  send(frame.lastElementChild!, 'pointerdown', 280, 380);
  send(frame, 'pointermove', 320, 420);
  send(frame, 'pointerup', 320, 420);
  expect(change).toHaveBeenCalledExactlyOnceWith(picture.id, {
    x: 200,
    y: 300,
    width: 120,
    height: 120,
  });
  vi.restoreAllMocks();
});

describe('the places', () => {
  it.each([
    ['upright', ''],
    ['turned in the file', '/Rotate 90'],
    ['turned the other way', '/Rotate 270'],
    ['whose corner is not at 0, 0', '/CropBox[100 200 500 700]'],
    ['with a larger unit', '/UserUnit 2'],
    ['with all of them', '/Rotate 180/CropBox[-10 20 500 700]/UserUnit 1.5'],
  ])('are those of the file, on a page %s', async (_, more) => {
    const { view, page } = await viewOn(more);
    view.update([note('drawing', { lines: [[120, 250, 130, 260]] })]);
    const { ours, theirs } = placesOf(page, shown()[0], 120, 250);
    expect(ours[0]).toBeCloseTo(theirs[0], 1);
    expect(ours[1]).toBeCloseTo(theirs[1], 1);
  });

  it('follow the size of the sheet by themselves', async () => {
    const { view, page } = await viewOn();
    view.update([note('drawing')]);
    const before = placesOf(page, shown()[0], 300, 200).ours;
    sheet.style.width = `${2 * sheet.offsetWidth}px`;
    sheet.style.height = `${2 * sheet.offsetHeight}px`;
    const after = placesOf(page, shown()[0], 300, 200).ours;
    expect(after[0]).toBeCloseTo(2 * before[0], 0);
    expect(after[1]).toBeCloseTo(2 * before[1], 0);
  });

  it('a page whose places are not numbers has no notes', async () => {
    const { page } = await viewOn();
    const viewport = pageViewport(page, 1);
    const broken = {
      getViewport: () => ({ ...viewport, transform: [1, 0, 0, 1, Number.NaN, 0] }),
    } as unknown as PDFPageProxy;
    const view = new NotesView(sheet, broken, OPTIONS);
    view.update([note('text')]);
    expect(sheet.children).toHaveLength(0);
    view.remove();
  });
});

describe('each kind', () => {
  it('a highlight fills its lines, in a layer of its own', async () => {
    const { view } = await viewOn();
    const quads = [NEW.highlight, { quads: [[10, 690, 60, 690, 10, 670, 60, 670]] }].flatMap(
      (from) => (from as { quads: number[][] }).quads,
    );
    view.update([note('text'), note('highlight', { quads, opacity: 0.5 })]);
    const [highlights, others] = roots();
    const path = highlights.querySelector('path')!;
    expect(path.getAttribute('d')).toBe(
      'M10 720L110 720L110 700L10 700ZM10 690L60 690L60 670L10 670Z',
    );
    expect(path.style.fill).toBe('rgb(255, 221, 87)');
    expect(path.style.fillOpacity).toBe('0.5');
    expect(highlights.classList).toContain('wj-pdf-highlights');
    expect(others.classList).not.toContain('wj-pdf-highlights');
    expect(others.querySelectorAll('text')).toHaveLength(1);
  });

  it('a drawing has a line for each one, and a dot for a single point', async () => {
    const { view } = await viewOn();
    const lines = [
      [1, 2, 3, 4, 5, 6],
      [7, 8],
    ];
    view.update([note('drawing', { lines, opacity: 0.4, thickness: 3 })]);
    const path = shown()[0] as SVGPathElement;
    expect(path.getAttribute('d')).toBe('M1 2L3 4L5 6M7 8L7 8');
    expect(path.style.fill).toBe('none');
    expect(path.style.stroke).toBe('rgb(224, 49, 49)');
    expect(path.style.strokeOpacity).toBe('0.4');
    expect(path.style.strokeWidth).toMatch(/^3(px)?$/);
    expect(path.style.strokeLinecap).toBe('round');
  });

  it('a text keeps its lines and its spaces, and is only text', async () => {
    const { view } = await viewOn();
    view.update([note('text', { x: 100, y: 500, size: 20, text: '<b>One</b>\r\n  two\n\nend' })]);
    const element = shown()[0] as SVGTextElement;
    const lines = [...element.querySelectorAll('tspan')];
    expect(lines.map((line) => line.textContent)).toEqual(['<b>One</b>', '  two', 'end']);
    expect(lines.map((line) => Number(line.getAttribute('y')))).toEqual([20, 47, 101]);
    expect(element.style.fontSize).toBe('20px');
    expect(element.querySelector('b')).toBeNull();
  });

  it.each([
    [0, 1, 0],
    [90, 0, -1],
    [180, -1, 0],
    [270, 0, 1],
  ])('a text of a page turned by %i goes its way', async (rotation, right, down) => {
    const { view, page } = await viewOn();
    view.update([note('text', { x: 300, y: 400, rotation })]);
    const matrix = (shown()[0] as SVGTextElement).getScreenCTM()!;
    const start = new DOMPoint(0, 0).matrixTransform(matrix);
    const next = new DOMPoint(75, 0).matrixTransform(matrix);
    expect([next.x - start.x, next.y - start.y].map(Math.round)).toEqual(
      [right * 100, down * 100].map(Math.round),
    );
    const { left, top } = sheet.getBoundingClientRect();
    const [x, y] = pageViewport(page, 1).convertToViewportPoint(300, 400);
    expect(start.x - left).toBeCloseTo(x, 1);
    expect(start.y - top).toBeCloseTo(y, 1);
  });

  it.each([0, 90, 180, 270])('a picture of a page turned by %i fills its box', async (rotation) => {
    const { view, page } = await viewOn();
    const members = { x: 100, y: 200, width: 60, height: 30, rotation, data: small() };
    view.update([note('picture', members)]);
    const image = shown()[0].querySelector('image')!;
    const box = image.getBoundingClientRect();
    const { left, top } = sheet.getBoundingClientRect();
    const [x, y] = pageViewport(page, 1).convertToViewportPoint(100, 230);
    expect(box.left - left).toBeCloseTo(x, 1);
    expect(box.top - top).toBeCloseTo(y, 1);
    expect(box.width).toBeCloseTo(80, 1);
    expect(box.height).toBeCloseTo(40, 1);
    // The corner that was at the top left for who put it there.
    const start = new DOMPoint(0, 0).matrixTransform(image.getScreenCTM()!);
    const corner = { 0: [0, 0], 90: [0, 40], 180: [80, 40], 270: [80, 0] }[rotation]!;
    expect(start.x - box.left).toBeCloseTo(corner[0], 1);
    expect(start.y - box.top).toBeCloseTo(corner[1], 1);
  });
});

/** A picture of 2 by 2 pixels. */
function small(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  return canvas.toDataURL();
}

/** A PNG that declares these pixels, and has none. */
function declared(width: number, height: number): string {
  const bytes = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, height].forEach((word, index) =>
    bytes.setUint32(4 * index, word),
  );
  return `data:image/png;base64,${btoa(String.fromCharCode(...new Uint8Array(bytes.buffer)))}`;
}

describe('a picture that cannot be shown', () => {
  const frame = () => shown()[0].querySelector('rect');

  it.each([
    ['is too large', declared(16_000, 16_000)],
    ['does not say how large it is', 'data:image/png;base64,iVBORw0KGgo='],
  ])('is never given to the browser when it %s', async (_, data) => {
    const { view } = await viewOn();
    view.update([note('picture', { data, alt: 'A signature' })]);
    expect(sheet.querySelector('image')).toBeNull();
    expect(frame()).not.toBeNull();
    expect(names()).toEqual(['A picture, A signature']);
  });

  it('is an empty frame when the browser cannot read it', async () => {
    const { view } = await viewOn();
    view.update([note('picture', { data: declared(10, 10) })]);
    await vi.waitFor(() => expect(frame()).not.toBeNull());
    expect(sheet.querySelector('image')).toBeNull();
    expect(names()).toEqual(['A picture']);
  });

  it('many large ones on a page are not all given to the browser', async () => {
    const { view } = await viewOn();
    const side = Math.floor(Math.sqrt(MAX_PAGE_PIXELS / 2));
    const pictures = ['a', 'b', 'c'].map((id) =>
      note('picture', { id, data: declared(side, side) }),
    );
    view.update(pictures);
    expect(sheet.querySelectorAll('image')).toHaveLength(2);
    // The room of one that goes away is for the next.
    view.update([pictures[0]]);
    view.update([pictures[0], pictures[2]]);
    expect(sheet.querySelectorAll('image')).toHaveLength(2);
  });
});

describe('texts with too many lines', () => {
  const lines = () => sheet.querySelectorAll('tspan').length;
  const text = (id: string) => note('text', { id, text: 'x\n'.repeat(5000) });

  it('an empty line makes no element', async () => {
    const { view } = await viewOn();
    view.update([note('text', { text: `a${'\n'.repeat(9998)}b` })]);
    expect(lines()).toBe(2);
  });

  it('those of a page have a limit, and the room of one is for the next', async () => {
    const { view } = await viewOn();
    const texts = ['a', 'b', 'c', 'd', 'e'].map(text);
    view.update(texts);
    expect(lines()).toBe(MAX_PAGE_LINES);
    expect(shown()[4].querySelector('tspan')).toBeNull();
    expect(names()).toHaveLength(5);
    view.update(texts.slice(1));
    expect(lines()).toBe(MAX_PAGE_LINES);
    expect(shown()[3].querySelectorAll('tspan')).toHaveLength(5000);
    view.update([texts[0]]);
    expect(lines()).toBe(5000);
  });
});

describe('update', () => {
  it('keeps the element of a note that did not change, and puts all in their order', async () => {
    const { view } = await viewOn();
    const [a, b, c] = ['a', 'b', 'c'].map((id) => note('text', { id, text: id }));
    view.update([a, b, c]);
    const [first, second, third] = shown();
    const changed = { ...b, text: 'B' } as WjPdfNote;
    view.update([c, changed, a]);
    expect(names()).toEqual(['A text, c', 'A text, B', 'A text, a']);
    expect(shown()[0]).toBe(third);
    expect(shown()[1]).not.toBe(second);
    expect(shown()[2]).toBe(first);
    view.update([a]);
    expect(shown()).toEqual([first]);
  });

  it('writes nothing in the DOM when nothing changes', async () => {
    const { view } = await viewOn();
    const notes = [note('text'), note('highlight'), note('drawing')];
    view.update(notes);
    const observer = new MutationObserver(() => undefined);
    observer.observe(sheet, { childList: true, subtree: true, attributes: true });
    view.update([...notes]);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });

  it('a note may become one of another kind, with the same id', async () => {
    const { view } = await viewOn();
    view.update([note('text', { id: 'a' })]);
    view.update([note('highlight', { id: 'a' })]);
    expect(names()).toEqual(['A highlight, words']);
    expect(roots().map((root) => root.querySelectorAll('[role="img"]').length)).toEqual([1]);
  });

  it('without notes there is nothing in the sheet, until they are back', async () => {
    const { view } = await viewOn();
    view.update([note('text')]);
    expect(roots()).toHaveLength(1);
    view.update([]);
    expect(sheet.children).toHaveLength(0);
    view.update([note('highlight')]);
    expect(names()).toEqual(['A highlight, words']);
    view.remove();
    expect(sheet.children).toHaveLength(0);
  });

  it('highlights are always under the others', async () => {
    const { view } = await viewOn();
    view.update([note('text')]);
    view.update([note('text'), note('highlight')]);
    expect(roots()[0].classList).toContain('wj-pdf-highlights');
    expect(roots()).toHaveLength(2);
  });
});

describe('the names', () => {
  it('say the kind, the words and the comment', async () => {
    const { view } = await viewOn();
    view.update([
      note('highlight', { text: 'two  \n words', comment: 'Look' }),
      note('text', { text: 'x'.repeat(500) }),
      note('drawing', { comment: 'An arrow' }),
      note('picture', { alt: undefined, data: small() }),
    ]);
    expect(names()).toEqual([
      'A highlight, two words, Look',
      `A text, ${'x'.repeat(200)}`,
      'A drawing, An arrow',
      'A picture',
    ]);
  });

  it('nothing else of a note is in the DOM', async () => {
    const { view } = await viewOn();
    view.update([note('drawing', { id: 'secret-id', layer: 'secret-layer', author: 'secret' })]);
    expect(sheet.innerHTML).not.toContain('secret');
  });
});
