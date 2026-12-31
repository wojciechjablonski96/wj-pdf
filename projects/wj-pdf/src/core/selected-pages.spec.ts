import { MAX_KEPT, NO_PAGES, pagesToKeep, selectedText } from './selected-pages';

/** A point of the document: a node, and an offset in it. */
type Point = readonly [node: Node, offset: number];

let before: HTMLElement;
let content: HTMLElement;
let after: HTMLElement;
let hosts: Map<HTMLElement, number>;

beforeEach(() => {
  [before, content, after] = ['before', '', 'after'].map((text) => {
    const element = document.body.appendChild(document.createElement('div'));
    element.textContent = text;
    return element;
  });
  hosts = new Map();
});

afterEach(() => {
  document.getSelection()!.removeAllRanges();
  [before, content, after].forEach((element) => element.remove());
  vi.restoreAllMocks();
});

/** Puts pages in the DOM, from 0, each with two lines of text. */
function addPages(...indexes: number[]): void {
  for (const index of indexes) {
    const host = content.appendChild(document.createElement('div'));
    host.innerHTML =
      `<canvas></canvas><div class="wj-pdf-text">` +
      `<span>first of ${index}</span><br><span>last of ${index}</span></div>`;
    hosts.set(host, index);
  }
}

const range = (first: number, end: number) =>
  Array.from({ length: end - first }, (_, i) => first + i);

function hostOf(index: number): HTMLElement {
  return [...hosts].find(([, page]) => page === index)![0];
}

/** A letter of the first or of the last line of a page. */
function letter(index: number, offset: number, line: 'first' | 'last' = 'first'): Point {
  const spans = hostOf(index).querySelectorAll('span');
  return [spans[line === 'first' ? 0 : 1].firstChild!, offset];
}

/** Selects as the reader does, from a point to another, also backwards. */
function select(from: Point, to: Point): Selection {
  const selection = document.getSelection()!;
  selection.setBaseAndExtent(...from, ...to);
  return selection;
}

const kept = (selection: Selection | null) => pagesToKeep(selection, hosts);

describe('pagesToKeep', () => {
  it('keeps the pages between the two ends, in both directions', () => {
    addPages(1, 2, 5, 6);
    expect(kept(select(letter(1, 2), letter(5, 3)))).toEqual({ first: 1, end: 6 });
    expect(kept(select(letter(5, 3), letter(1, 2)))).toEqual({ first: 1, end: 6 });
  });

  it('keeps up to 50 pages, from where the reader began', () => {
    addPages(1, 2, 50, 51, 79);
    expect(MAX_KEPT).toBe(50);
    expect(kept(select(letter(1, 2), letter(50, 3)))).toEqual({ first: 1, end: 51 });
    expect(kept(select(letter(1, 2), letter(51, 3)))).toEqual({ first: 1, end: 51 });
    expect(kept(select(letter(1, 2), letter(79, 3)))).toEqual({ first: 1, end: 51 });
    expect(kept(select(letter(79, 3), letter(1, 2)))).toEqual({ first: 30, end: 80 });
  });

  it('keeps the page of a click on the text, and nothing for one elsewhere', () => {
    addPages(4);
    expect(kept(select(letter(4, 2), letter(4, 2)))).toEqual({ first: 4, end: 5 });
    expect(kept(select([hostOf(4), 0], [hostOf(4), 0]))).toEqual(NO_PAGES);
    expect(kept(select([content, 0], [content, 0]))).toEqual(NO_PAGES);
    expect(kept(select([before.firstChild!, 1], [before.firstChild!, 1]))).toEqual(NO_PAGES);
  });

  it('counts an end outside the viewer as the last mounted page', () => {
    addPages(4, 5, 6);
    const [above, below]: Point[] = [
      [before.firstChild!, 2],
      [after.firstChild!, 2],
    ];
    expect(kept(select(above, letter(5, 2)))).toEqual({ first: 4, end: 6 });
    expect(kept(select(letter(5, 2), below))).toEqual({ first: 5, end: 7 });
    expect(kept(select(below, above))).toEqual({ first: 4, end: 7 });
    expect(kept(select(above, [before.firstChild!, 4]))).toEqual(NO_PAGES);
  });

  it('changes nothing when the far end has left the DOM', () => {
    addPages(...range(1, 51), 79);
    expect(kept(select(letter(1, 2), letter(79, 3)))).toEqual({ first: 1, end: 51 });
    hostOf(79).remove();
    hosts.delete(hostOf(79));
    expect(document.getSelection()!.focusNode).toBe(content);
    expect(kept(document.getSelection())).toEqual({ first: 1, end: 51 });
    hosts.clear();
    content.replaceChildren();
    addPages(1, ...range(30, 80));
    expect(kept(select(letter(79, 3), letter(1, 2)))).toEqual({ first: 30, end: 80 });
    hostOf(1).remove();
    hosts.delete(hostOf(1));
    expect(document.getSelection()!.focusNode).toBe(content);
    expect(kept(document.getSelection())).toEqual({ first: 30, end: 80 });
  });

  it('follows an end between two pages', () => {
    addPages(1, 2, 3);
    expect(kept(select(letter(1, 2), [content, 2]))).toEqual({ first: 1, end: 3 });
    expect(kept(select(letter(3, 2), [content, 1]))).toEqual({ first: 2, end: 4 });
  });

  it('takes the several ranges of Firefox for one', () => {
    addPages(1, 2, 3, 70);
    const part = (from: Point, to: Point) => {
      const one = document.createRange();
      one.setStart(...from);
      one.setEnd(...to);
      return one;
    };
    const parts = [
      part(letter(1, 2), letter(1, 4)),
      part(letter(2, 0), letter(2, 4)),
      part(letter(70, 0), letter(70, 3)),
    ];
    const fake = (from: Point, to: Point) =>
      ({
        rangeCount: parts.length,
        getRangeAt: (index: number) => parts[index],
        isCollapsed: false,
        anchorNode: from[0],
        anchorOffset: from[1],
        focusNode: to[0],
        focusOffset: to[1],
      }) as Selection;
    // The direction is that of the last range.
    expect(kept(fake(letter(70, 0), letter(70, 3)))).toEqual({ first: 1, end: 51 });
    expect(kept(fake(letter(70, 3), letter(70, 0)))).toEqual({ first: 21, end: 71 });
    const { text } = selectedText(fake(letter(3, 0), letter(3, 3)), hosts);
    expect(text).toMatch(/^rst of 1\n/);
  });

  it('keeps nothing without a selection, or in another part of the app', () => {
    addPages(1);
    expect(kept(null)).toEqual(NO_PAGES);
    document.getSelection()!.removeAllRanges();
    expect(kept(document.getSelection())).toEqual(NO_PAGES);
    expect(kept(select([before, 0], [before, 1]))).toEqual(NO_PAGES);
  });
});

describe('selectedText', () => {
  const textOf = (selection: Selection | null) => selectedText(selection, hosts);
  const page = (index: number) => `first of ${index}\nlast of ${index}`;

  it('is cut at both ends, with the new lines of pdf.js', () => {
    addPages(1);
    expect(textOf(select(letter(1, 2), letter(1, 4, 'last')))).toEqual({
      text: 'rst of 1\nlast',
      missing: 0,
    });
    expect(textOf(select(letter(1, 2), letter(1, 5))).text).toBe('rst');
    expect(textOf(select(letter(1, 5), letter(1, 2))).text).toBe('rst');
  });

  it('has a new line between two pages, in their order', () => {
    addPages(1, 2, 3);
    hosts = new Map([...hosts].reverse());
    const all = select([content, 0], [content, 3]);
    expect(textOf(all).text).toBe([1, 2, 3].map(page).join('\n'));
  });

  it('has one new line where pdf.js ends a page with one, or a page has no text', () => {
    addPages(1, 2, 3);
    hostOf(1).querySelector('.wj-pdf-text')!.append(document.createElement('br'));
    hostOf(2).querySelector('.wj-pdf-text')!.replaceChildren();
    const { text, missing } = textOf(select(letter(1, 0, 'last'), letter(3, 5)));
    expect(text).toBe('last of 1\nfirst');
    expect(missing).toBe(0);
  });

  it('has up to 50 pages', () => {
    addPages(...range(1, 53));
    const { text } = textOf(select(letter(1, 0), letter(52, 5)));
    expect(text).toBe(range(1, 51).map(page).join('\n'));
  });

  it('has the pages that it is asked for, when they are more', () => {
    addPages(...range(1, 53));
    const all = select([content, 0], [content, 52]);
    expect(selectedText(all, hosts, { first: 0, end: 60 })).toEqual({
      text: range(1, 53).map(page).join('\n'),
      missing: 8,
    });
  });

  it('counts the pages without a text yet, also those that are not mounted', () => {
    addPages(1, 2, 5);
    hostOf(2).querySelector('.wj-pdf-text')!.remove();
    expect(textOf(select(letter(1, 0, 'last'), letter(5, 5)))).toEqual({
      text: 'last of 1\nfirst',
      missing: 3,
    });
  });

  it('has nothing of a page that is touched beside its text', () => {
    addPages(1, 2);
    expect(textOf(select([hostOf(1), 2], letter(2, 5))).text).toBe('first');
    expect(textOf(select(letter(1, 0, 'last'), [hostOf(2), 1])).text).toBe('last of 1');
  });

  it('has no null characters', () => {
    addPages(1);
    letter(1, 0)[0].nodeValue = 'a\0b';
    expect(textOf(select(letter(1, 0), letter(1, 3))).text).toBe('ab');
  });

  it('is empty without a selection, and for a click', () => {
    addPages(1);
    const nothing = { text: '', missing: 0 };
    expect(textOf(null)).toEqual(nothing);
    expect(textOf(select(letter(1, 2), letter(1, 2)))).toEqual(nothing);
    document.getSelection()!.removeAllRanges();
    expect(textOf(document.getSelection())).toEqual(nothing);
  });
});
