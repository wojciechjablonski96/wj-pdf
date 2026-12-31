import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { PageMarks, type TextContent } from './marked-text';
import { MAX_DECLARED } from './struct-tree';
import { StructureLayer, type StructureOptions } from './structure-layer';

const warned = vi.fn<(problem: string) => void>();
const getStructTree = vi.fn<() => Promise<unknown>>();
const page = { getStructTree } as unknown as PDFPageProxy;
const layers: StructureLayer[] = [];
let host: HTMLElement;
let pdf: PDFDocumentProxy;
let isOpen: boolean;

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  pdf = {} as PDFDocumentProxy;
  isOpen = true;
});

afterEach(() => {
  layers.splice(0).forEach((layer) => layer.remove());
  host.remove();
  warned.mockReset();
  getStructTree.mockReset();
});

function create(options: Partial<StructureOptions> = {}): StructureLayer {
  const layer = new StructureLayer(pdf, page, { isOpen: () => isOpen, warn: warned, ...options });
  layers.push(layer);
  return layer;
}

/** A text of the page, in a mark with this id, or in none. */
type Written = readonly [id: string | null, text: string, tag?: string];

/** Puts a text in the host, as pdf.js does: a piece without letters is not in the container. */
function textOf(...written: Written[]) {
  const marks = new PageMarks();
  const container = host.appendChild(document.createElement('div'));
  container.lang = 'en';
  const pieces = written.map(([id, str, tag = 'P']) => {
    marks.read([
      { type: 'beginMarkedContentProps', id, tag },
      { str },
      { type: 'endMarkedContent' },
    ] as unknown as TextContent['items']);
    const piece = document.createElement('span');
    piece.setAttribute('role', 'presentation');
    piece.textContent = str;
    if (str) {
      container.append(piece);
    }
    return piece;
  });
  return { container, pieces, marks };
}

function linkOf(name: string): HTMLElement {
  const link = host.appendChild(document.createElement('a'));
  link.ariaLabel = name;
  return link;
}

const content = (id: string) => ({ type: 'content', id });
const annotation = (id: string) => ({ type: 'annotation', id: `pdfjs_internal_id_${id}` });
const el = (role: string, children: object[], more: object = {}) => ({ role, children, ...more });
const answer = (...children: object[]) => getStructTree.mockResolvedValue(el('Root', children));

const tree = () => host.querySelector<HTMLElement>('.wj-pdf-structure');
const arrived = () => vi.waitFor(() => expect(tree()).not.toBeNull());
const pause = (milliseconds = 30) => new Promise((resolve) => setTimeout(resolve, milliseconds));
/** The texts that an element owns, in order. */
const ownedBy = (element: Element | null | undefined) =>
  (element?.getAttribute('aria-owns') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);
const NO_LINKS = new Map<string, HTMLElement>();

describe('StructureLayer, the parts of a page', () => {
  it('puts the tree before the text, which stays where it is', async () => {
    answer(el('H1', [content('a')]), el('P', [content('b'), content('c')]));
    const text = textOf(['a', 'Title'], ['b', 'One'], ['c', 'two'], [null, 'loose']);
    const layer = create();
    layer.addText(text);
    layer.addLinks(NO_LINKS);
    await arrived();
    expect(tree()?.nextElementSibling).toBe(text.container);
    expect(tree()?.lang).toBe('en');
    expect(tree()?.textContent).toBe('');
    const [heading, paragraph] = tree()!.children;
    expect([heading.role, heading.ariaLevel]).toEqual(['heading', '1']);
    expect(ownedBy(heading.firstElementChild)).toEqual(['Title']);
    expect(paragraph.role).toBe('paragraph');
    expect(ownedBy(paragraph.firstElementChild)).toEqual(['One', 'two']);
    expect([...text.container.children]).toEqual(text.pieces);
    expect(text.pieces.map(({ role }) => role)).toEqual([null, null, null, 'presentation']);
    expect(text.pieces[3].id).toBe('');
    expect(warned).not.toHaveBeenCalled();
  });

  it('gives other ids to the pieces of another viewer', async () => {
    answer(el('P', [content('a')]));
    const texts = [textOf(['a', 'One']), textOf(['a', 'One'])];
    texts.forEach((text) => {
      const layer = create();
      layer.addText(text);
      layer.addLinks(NO_LINKS);
    });
    await vi.waitFor(() => expect(host.querySelectorAll('.wj-pdf-structure')).toHaveLength(2));
    const [one, other] = texts.map(({ pieces }) => pieces[0].id);
    expect(one).toMatch(/^wj-pdf-part-\d+$/);
    expect(other).not.toBe(one);
  });

  it('says what a cell takes, and what a picture shows, never as HTML', async () => {
    const alt = '<img src=x onerror=alert(1)>"';
    answer(
      el('Table', [el('TR', [el('TD', [content('a')], { rowSpan: 2, colSpan: 3 })])]),
      el('Figure', [content('b')], { alt }),
    );
    const layer = create();
    layer.addText(textOf(['a', 'Cell'], ['b', '', 'Figure']));
    layer.addLinks(NO_LINKS);
    await arrived();
    const cell = tree()?.querySelector('[role=cell]');
    expect([cell?.ariaRowSpan, cell?.ariaColSpan]).toEqual(['2', '3']);
    expect(tree()?.querySelector('[role=img]')?.ariaLabel).toBe(alt);
    expect(tree()?.querySelector('img')).toBeNull();
  });

  it('hides the decoration, only when there is a tree', async () => {
    const written: Written[] = [
      ['a', 'One'],
      [null, '3', 'Artifact'],
    ];
    answer(el('P', [content('other')]));
    const untouched = textOf(...written);
    const without = create();
    without.addText(untouched);
    without.addLinks(NO_LINKS);
    await vi.waitFor(() => expect(getStructTree).toHaveBeenCalledOnce());
    await pause();
    expect(tree()).toBeNull();
    expect(untouched.pieces.map(({ ariaHidden }) => ariaHidden)).toEqual([null, null]);

    answer(el('P', [content('a')]));
    const text = textOf(...written);
    const layer = create();
    layer.addText(text);
    layer.addLinks(NO_LINKS);
    await arrived();
    expect(text.pieces.map(({ ariaHidden }) => ariaHidden)).toEqual([null, 'true']);
  });

  it('gives the language of a part to its pieces, and the inner one wins', async () => {
    answer(
      el('P', [content('a'), el('Span', [content('b')], { lang: 'fr' })], { lang: 'it' }),
      el('P', [content('c')]),
      el('Figure', [content('d')], { lang: 'it', alt: 'Un gatto' }),
    );
    const text = textOf(['a', 'Una'], ['b', 'phrase'], ['c', 'plain'], ['d', 'Gatto']);
    const layer = create();
    layer.addText(text);
    layer.addLinks(NO_LINKS);
    await arrived();
    expect(text.pieces.map(({ lang }) => lang)).toEqual(['it', 'fr', '', 'it']);
    // Without the attribute: an empty one would hide the language around.
    const written = (element: Element | null) => element?.getAttribute('lang');
    expect([...tree()!.children].map(written)).toEqual(['it', null, 'it']);
    expect(written(tree()!.querySelector('[role=img]'))).toBeNull();
  });
});

describe('StructureLayer, the letters of another language', () => {
  it.each(['ja', 'ar', 'ko'])('leaves the pieces in %s as wide as they are', async (lang) => {
    answer(el('P', [content('a'), content('b')], { lang }), el('P', [content('c')]));
    const text = textOf(['a', 'Page 2'], ['b', 'x'], ['c', 'Page 3']);
    text.pieces.forEach(({ style }) =>
      Object.assign(style, {
        position: 'absolute',
        font: '40px sans-serif',
        transform: 'scaleX(var(--scale-x, 1))',
      }),
    );
    text.pieces[0].style.setProperty('--scale-x', '1.5');
    const widths = () => text.pieces.map((piece) => piece.getBoundingClientRect().width);
    const before = widths();
    const layer = create();
    layer.addText(text);
    layer.addLinks(NO_LINKS);
    await arrived();
    expect(text.pieces.map((piece) => piece.lang)).toEqual([lang, lang, '']);
    widths().forEach((width, index) => expect(width).toBeCloseTo(before[index], 1));
    expect(text.pieces[2].style.getPropertyValue('--scale-x')).toBe('');
  });

  it('does not touch those in the language of the document', async () => {
    answer(el('P', [el('Span', [content('a')], { lang: 'en' })], { lang: 'it' }));
    const text = textOf(['a', 'One']);
    const layer = create();
    layer.addText(text);
    layer.addLinks(NO_LINKS);
    await arrived();
    expect(text.pieces[0].hasAttribute('lang')).toBe(false);
  });
});

describe('StructureLayer, when it asks', () => {
  it('waits for the text and for the links, in either order, and asks once', async () => {
    answer(el('P', [content('a')]));
    const text = textOf(['a', 'One']);
    const layer = create();
    layer.addLinks(NO_LINKS);
    expect(getStructTree).not.toHaveBeenCalled();
    layer.addText(text);
    expect(getStructTree).toHaveBeenCalledOnce();
    await arrived();
    layer.removeLinks();
    layer.addLinks(NO_LINKS);
    expect(getStructTree).toHaveBeenCalledOnce();
  });

  it('does not ask for a page without marks', () => {
    const layer = create();
    layer.addLinks(NO_LINKS);
    layer.addText(textOf([null, 'One']));
    expect(getStructTree).not.toHaveBeenCalled();
  });

  it.each([
    ['removed', (layer: StructureLayer) => layer.remove()],
    ['of a closed document', () => (isOpen = false)],
  ])('puts nothing in a page that is %s meanwhile', async (_, leave) => {
    const held = deferred<unknown>();
    getStructTree.mockReturnValue(held.promise);
    const layer = create();
    layer.addText(textOf(['a', 'One']));
    layer.addLinks(NO_LINKS);
    leave(layer);
    held.resolve(el('Root', [el('P', [content('a')])]));
    await pause();
    expect(tree()).toBeNull();
    expect(warned).not.toHaveBeenCalled();
  });

  it('goes away with the page', async () => {
    answer(el('P', [content('a')]));
    const layer = create();
    layer.addText(textOf(['a', 'One']));
    layer.addLinks(NO_LINKS);
    await arrived();
    layer.remove();
    expect(tree()).toBeNull();
  });

  it('leaves the text as it is when the file has no structure', async () => {
    getStructTree.mockResolvedValue(null);
    const layer = create();
    layer.addText(textOf(['a', 'One']));
    layer.addLinks(NO_LINKS);
    await pause();
    expect(tree()).toBeNull();
    expect(warned).not.toHaveBeenCalled();
  });

  it('tells of a structure that cannot be read, only while the document is open', async () => {
    getStructTree.mockRejectedValue(new Error('broken'));
    const layer = create();
    layer.addText(textOf(['a', 'One']));
    layer.addLinks(NO_LINKS);
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('broken')),
    );
    isOpen = false;
    const closed = create();
    closed.addText(textOf(['a', 'One']));
    closed.addLinks(NO_LINKS);
    await pause();
    expect(warned).toHaveBeenCalledOnce();
  });

  it('asks nothing more of a document whose structure is too large', async () => {
    const parts = Array.from({ length: MAX_DECLARED }, () => el('P', []));
    getStructTree.mockResolvedValue(el('Root', [el('P', [content('a')]), ...parts]));
    const ask = () => {
      const layer = create();
      layer.addText(textOf(['a', 'One']));
      layer.addLinks(NO_LINKS);
    };
    ask();
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('too large')),
    );
    ask();
    expect(getStructTree).toHaveBeenCalledOnce();
    expect(tree()).toBeNull();
  });

  it('counts the time also when the page has left', async () => {
    getStructTree.mockReturnValue(new Promise(() => undefined));
    const left = create({ timeLimit: 20 });
    left.addText(textOf(['a', 'One']));
    left.addLinks(NO_LINKS);
    left.remove();
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('0.02 seconds')),
    );
    const next = create();
    next.addText(textOf(['a', 'One']));
    next.addLinks(NO_LINKS);
    expect(getStructTree).toHaveBeenCalledOnce();
  });

  it('asks nothing more of a document whose structure does not come', async () => {
    getStructTree.mockReturnValue(new Promise(() => undefined));
    const late = create({ timeLimit: 20 });
    late.addText(textOf(['a', 'One']));
    late.addLinks(NO_LINKS);
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('0.02 seconds')),
    );
    const next = create();
    next.addText(textOf(['a', 'One']));
    next.addLinks(NO_LINKS);
    expect(getStructTree).toHaveBeenCalledOnce();

    pdf = {} as PDFDocumentProxy;
    const other = create();
    other.addText(textOf(['a', 'One']));
    other.addLinks(NO_LINKS);
    expect(getStructTree).toHaveBeenCalledTimes(2);
  });
});

describe('StructureLayer, links', () => {
  /** "See [the site] now", where the link is the annotation 7R. */
  async function sentence(name: string, links = new Map([['7R', linkOf(name)]])) {
    answer(
      el('P', [
        content('a'),
        el('Link', [content('b'), content('c'), annotation('7R')]),
        content('d'),
      ]),
    );
    const text = textOf(['a', 'See '], ['b', 'the '], ['c', 'site'], ['d', ' now']);
    const layer = create();
    layer.addText(text);
    layer.addLinks(links);
    await arrived();
    const link = tree()!.querySelector('[role=paragraph]')!.children[1];
    const hidden = () => text.pieces.map(({ ariaHidden }) => ariaHidden === 'true');
    return { layer, hidden, owner: link.children[0], pieces: link.children[1] };
  }

  it('puts a link in its place, and hides the text that it says already', async () => {
    const link = linkOf('the site');
    const { owner, hidden } = await sentence('', new Map([['7R', link]]));
    expect(owner.getAttribute('aria-owns')).toBe(link.id);
    expect(link.id).toMatch(/^wj-pdf-part-\d+$/);
    expect(hidden()).toEqual([false, true, true, false]);
  });

  it('knows the text of a link with other parts in it, and its language', async () => {
    const link = linkOf('le grand site');
    const inner = el('Em', [content('b')]);
    answer(
      el('Link', [content('a'), inner, content('c'), annotation('7R')], { lang: 'fr' }),
      el('Link', [content('d'), annotation('8R')], { lang: 'fr' }),
    );
    const other = linkOf('Page 4');
    const text = textOf(['a', 'le '], ['b', 'grand'], ['c', ' site'], ['d', 'ici']);
    const layer = create();
    layer.addText(text);
    layer.addLinks(
      new Map([
        ['7R', link],
        ['8R', other],
      ]),
    );
    await arrived();
    expect(text.pieces.map(({ ariaHidden }) => ariaHidden)).toEqual(['true', 'true', 'true', null]);
    expect([link.lang, other.lang]).toEqual(['fr', '']);
  });

  it('reads both when the name of the link is another', async () => {
    const { owner, hidden, pieces } = await sentence('To page 4');
    expect(owner.hasAttribute('aria-owns')).toBe(true);
    expect(ownedBy(pieces)).toEqual(['the ', 'site']);
    expect(hidden()).toEqual([false, false, false, false]);
  });

  it('shows the text again when the link leaves, and takes the new one', async () => {
    const { layer, owner, hidden } = await sentence('the site');
    layer.removeLinks();
    expect(owner.hasAttribute('aria-owns')).toBe(false);
    expect(hidden()).toEqual([false, false, false, false]);
    const link = linkOf('the site');
    layer.addLinks(new Map([['7R', link]]));
    expect(owner.getAttribute('aria-owns')).toBe(link.id);
    expect(hidden()).toEqual([false, true, true, false]);
  });

  it('reads the text of a link that is not shown', async () => {
    const { owner, hidden } = await sentence('', new Map([['8R', linkOf('Other')]]));
    expect(owner.hasAttribute('aria-owns')).toBe(false);
    expect(hidden()).toEqual([false, false, false, false]);
  });

  it('has no link when they leave while the tree arrives', async () => {
    const held = deferred<unknown>();
    getStructTree.mockReturnValue(held.promise);
    const text = textOf(['a', 'site']);
    const layer = create();
    layer.addText(text);
    layer.addLinks(new Map([['7R', linkOf('site')]]));
    layer.removeLinks();
    held.resolve(el('Root', [el('Link', [content('a'), annotation('7R')])]));
    await arrived();
    expect(text.pieces[0].ariaHidden).toBeNull();
    expect(tree()?.firstElementChild?.firstElementChild?.hasAttribute('aria-owns')).toBe(false);
  });
});
