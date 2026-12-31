import type { PageRange } from './layout';
import { selectAll } from './select-all';
import type { SelectedText } from './selected-pages';
import { DRAGGING_CLASS, dropSelection, followSelection, SELECTING_CLASS } from './selection';

let app: HTMLElement;
let scroller: HTMLElement;
let page: HTMLElement;
let hosts: Map<HTMLElement, number>;
let stop: () => void;
const changed = vi.fn<(pages: PageRange) => void>();
const missing = vi.fn<(count: number) => void>();
const allCopied = vi.fn<(first: SelectedText) => void>();
let pageCount: number;

beforeEach(() => {
  app = document.body.appendChild(document.createElement('div'));
  app.innerHTML =
    `<p>of the app</p><div class="scroller"><div class="page"><div class="wj-pdf-text">` +
    `<span>first</span><br><span>last</span></div></div></div>`;
  scroller = app.querySelector('.scroller')!;
  page = app.querySelector('.page')!;
  hosts = new Map([[page, 3]]);
  pageCount = 10;
  stop = followSelection(scroller, {
    hosts,
    pageCount: () => pageCount,
    changed,
    missing,
    canDrag: () => true,
    allCopied,
  });
});

afterEach(() => {
  stop();
  document.getSelection()!.removeAllRanges();
  app.remove();
  vi.clearAllMocks();
});

const span = (index: number) => app.querySelectorAll('span')[index];
const appText = () => app.querySelector('p')!.firstChild!;
const layer = () => app.querySelector('.wj-pdf-text')!;
const isSelecting = () => scroller.classList.contains(SELECTING_CLASS);

function select(from: Node, fromOffset: number, to: Node, toOffset: number): void {
  document.getSelection()!.setBaseAndExtent(from, fromOffset, to, toOffset);
}

/** The text of the page, from its second letter. */
const selectText = () => select(span(0).firstChild!, 1, span(1).firstChild!, 4);

function send(target: EventTarget, type: string, init: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, ...init }));
}

/** The browser tells of a new selection later: the test does not wait for it. */
const tell = () => document.dispatchEvent(new Event('selectionchange'));

describe('followSelection, the pages', () => {
  it('tells the pages to keep at each change of the selection', async () => {
    selectText();
    await vi.waitFor(() => expect(changed).toHaveBeenLastCalledWith({ first: 3, end: 4 }));
    select(appText(), 0, appText(), 2);
    await vi.waitFor(() => expect(changed).toHaveBeenLastCalledWith({ first: 0, end: 0 }));
  });

  it('stops', () => {
    stop();
    selectText();
    tell();
    send(span(0), 'pointerdown');
    expect(changed).not.toHaveBeenCalled();
    expect(isSelecting()).toBe(false);
    expect(copy().defaultPrevented).toBe(false);
  });
});

function copy(target: Element = span(0), before?: (event: ClipboardEvent) => void): ClipboardEvent {
  const clipboardData = new DataTransfer();
  const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData });
  before?.(event);
  target.dispatchEvent(event);
  return event;
}

describe('followSelection, the copy', () => {
  it('writes plain text only', () => {
    selectText();
    const event = copy();
    expect(event.defaultPrevented).toBe(true);
    expect([...event.clipboardData!.types]).toEqual(['text/plain']);
    expect(event.clipboardData!.getData('text/plain')).toBe('irst\nlast');
    expect(missing).not.toHaveBeenCalled();
  });

  it('tells how many pages are missing from it', () => {
    const next = scroller.appendChild(document.createElement('div'));
    hosts.set(next, 5);
    select(span(0).firstChild!, 0, scroller, 2);
    expect(copy().clipboardData!.getData('text/plain')).toBe('first\nlast');
    expect(missing).toHaveBeenCalledExactlyOnceWith(2);
  });

  it.each([
    ['nothing is selected', () => document.getSelection()!.removeAllRanges()],
    ['there is only a caret', () => select(span(0).firstChild!, 1, span(0).firstChild!, 1)],
    ['the start is outside', () => select(appText(), 1, span(1).firstChild!, 2)],
    ['the end is outside', () => select(span(1).firstChild!, 2, appText(), 1)],
    ['there is no text', () => select(page, 0, layer(), 0)],
  ])('is left to the browser when %s', (_, choose) => {
    choose();
    const event = copy();
    expect(event.defaultPrevented).toBe(false);
    expect(event.clipboardData!.types).toHaveLength(0);
  });

  it('is left to the app that has already answered', () => {
    selectText();
    const event = copy(span(0), (copied) =>
      span(0).addEventListener('copy', () => copied.preventDefault(), { once: true }),
    );
    expect(event.clipboardData!.types).toHaveLength(0);
  });
});

describe('followSelection, the whole document', () => {
  function press(): KeyboardEvent {
    const init = { key: 'a', ctrlKey: true, bubbles: true, cancelable: true };
    const event = new KeyboardEvent('keydown', init);
    span(0).dispatchEvent(event);
    return event;
  }

  it('is selected with its key, and keeps no page', async () => {
    expect(press().defaultPrevented).toBe(true);
    expect(String(document.getSelection())).not.toContain('of the app');
    tell();
    expect(changed).toHaveBeenLastCalledWith({ first: 0, end: 0 });
    // Once the reader has changed it, it is like any other.
    document.getSelection()!.extend(span(1).firstChild!, 2);
    tell();
    expect(changed).toHaveBeenLastCalledWith({ first: 3, end: 4 });
    copy();
    expect(allCopied).not.toHaveBeenCalled();
  });

  it('is copied with the pages of the DOM, and tells of the others', () => {
    press();
    const event = copy();
    expect(event.defaultPrevented).toBe(true);
    expect(event.clipboardData!.getData('text/plain')).toBe('first\nlast');
    expect(allCopied).toHaveBeenCalledExactlyOnceWith({ text: 'first\nlast', missing: 9 });
    expect(missing).not.toHaveBeenCalled();
  });

  it('is copied also while no page of the DOM has a text', () => {
    layer().remove();
    selectAll(scroller);
    expect(copy(page).defaultPrevented).toBe(false);
    expect(allCopied).toHaveBeenCalledExactlyOnceWith({ text: '', missing: 10 });
  });

  it('is left to the browser without a document', () => {
    pageCount = 0;
    expect(press().defaultPrevented).toBe(false);
    selectAll(scroller);
    copy();
    expect(allCopied).not.toHaveBeenCalled();
  });
});

describe('followSelection, a drag', () => {
  it('selects only text from its start on a text', () => {
    send(span(0), 'pointerdown');
    expect(isSelecting()).toBe(true);
    send(document, 'pointerup');
    expect(isSelecting()).toBe(false);
  });

  it('from a blank, only when it has come on a text and has selected some', () => {
    send(layer(), 'pointerdown');
    send(span(0), 'pointerover');
    expect(isSelecting()).toBe(false);
    selectText();
    tell();
    expect(isSelecting()).toBe(true);
  });

  it('from a blank, not while it is still there', () => {
    send(page, 'pointerdown');
    selectText();
    tell();
    expect(isSelecting()).toBe(false);
    send(span(1), 'pointerover');
    expect(isSelecting()).toBe(true);
    send(layer(), 'pointerover');
    expect(isSelecting()).toBe(true);
  });

  it('takes the links away until its end, unless it starts on one, or in the app', () => {
    page.insertAdjacentHTML('beforeend', '<div class="wj-pdf-links"><a><span></span></a></div>');
    const isDragging = () => scroller.classList.contains(DRAGGING_CLASS);
    for (const start of [page.querySelector('.wj-pdf-links span')!, app]) {
      send(start, 'pointerdown');
      expect(isDragging()).toBe(false);
    }
    for (const start of [span(0), layer(), scroller]) {
      send(start, 'pointerdown');
      expect(isDragging()).toBe(true);
      send(document, 'pointerup');
      expect(isDragging()).toBe(false);
    }
  });

  it('takes the links away in a shadow root too', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    document.body.append(root.host);
    root.append(app);
    send(layer(), 'pointerdown', { composed: true });
    expect(scroller.classList.contains(DRAGGING_CLASS)).toBe(true);
    send(document, 'pointerup');
    root.host.remove();
  });

  it.each([
    ['another button', () => send(span(0), 'pointerdown', { button: 2 })],
    ['another finger', () => send(span(0), 'pointerdown', { isPrimary: false })],
    ['a start in the app', () => send(app, 'pointerdown')],
    ['no button', () => undefined],
  ])('does not count with %s', (_, start) => {
    start();
    selectText();
    send(span(1), 'pointerover');
    tell();
    expect(isSelecting()).toBe(false);
  });

  it.each([
    ['is cancelled', () => send(document, 'pointercancel')],
    ['loses the window', () => window.dispatchEvent(new Event('blur'))],
    ['is followed by another elsewhere', () => send(app, 'pointerdown')],
    ['has no more listeners', () => stop()],
  ])('ends when it %s', (_, end) => {
    send(span(0), 'pointerdown');
    selectText();
    end();
    expect(isSelecting()).toBe(false);
    send(span(1), 'pointerover');
    expect(isSelecting()).toBe(false);
  });

  it('ends also in an app that stops the events', () => {
    app.addEventListener('pointerup', (event) => event.stopPropagation());
    send(span(0), 'pointerdown');
    send(span(0), 'pointerup');
    expect(isSelecting()).toBe(false);
  });
});

describe('dropSelection', () => {
  it('removes a selection with an end in the viewer', () => {
    for (const choose of [
      selectText,
      () => select(appText(), 1, span(1).firstChild!, 2),
      () => select(span(1).firstChild!, 2, appText(), 1),
    ]) {
      choose();
      dropSelection(scroller);
      expect(document.getSelection()!.rangeCount).toBe(0);
    }
  });

  it('leaves the others', () => {
    select(appText(), 1, appText(), 3);
    dropSelection(scroller);
    expect(document.getSelection()!.toString()).toBe('f ');
    document.getSelection()!.removeAllRanges();
    dropSelection(scroller);
  });
});
