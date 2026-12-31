import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import type { Target } from './destinations';
import { MAX_AREAS, showLinks, type LinkOptions, type PageLinks } from './links';
import { Loader } from './loader';

let pdf: PDFDocumentProxy;
let page: PDFPageProxy;
let close: () => void;
let host: HTMLElement;
let isOpen: boolean;
const followed = vi.fn<(target: Target) => void>();
const warned = vi.fn<(problem: string) => void>();
const removes: (() => void)[] = [];

beforeAll(async () => {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  close = loader.load('/wj-test/links.pdf');
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status === 'ready') {
    pdf = state.document;
    page = await pdf.getPage(1);
  }
});

afterAll(() => close());

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  Object.assign(host.style, { position: 'relative', width: '595px', height: '842px' });
  isOpen = true;
});

afterEach(() => {
  removes.splice(0).forEach((remove) => remove());
  host.remove();
  followed.mockReset();
  warned.mockReset();
  vi.restoreAllMocks();
});

function start(options: Partial<LinkOptions> = {}, shown = page): PageLinks {
  const started = showLinks(pdf, shown, host, {
    follow: followed,
    warn: warned,
    isOpen: () => isOpen,
    linkToPage: (number) => `To page ${number}`,
    ...options,
  });
  removes.push(started.remove);
  return started;
}

const show = (...how: Parameters<typeof start>) => start(...how).remove;

const layer = () => host.querySelector<HTMLElement>('.wj-pdf-links');
const links = () => [...host.querySelectorAll('a')];
const names = () => links().map((link) => link.getAttribute('aria-label'));
const pause = (milliseconds = 50) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const arrived = () => vi.waitFor(() => expect(layer()).not.toBeNull(), 5000);

const WEB = {
  subtype: 'Link',
  annotationFlags: 0,
  url: 'https://links.test/',
  rect: [0, 0, 60, 84],
};
/** To page 3. */
const INSIDE = { ...WEB, url: undefined, dest: [2, { name: 'Fit' }] };

/** The page says that it has these. */
function give(...annotations: object[]): void {
  vi.spyOn(page, 'getAnnotations').mockResolvedValue(annotations);
}

/** What a link has once it is there, after giving one that is good for sure. */
async function shownWith(annotation: object): Promise<HTMLAnchorElement | undefined> {
  give(annotation, { ...WEB, overlaidText: 'the last' });
  show();
  await arrived();
  return links().find((link) => link.getAttribute('aria-label') !== 'the last');
}

/** Left, top, width and height, in % of what is around. */
const placeOf = ({ style }: HTMLElement) =>
  [style.left, style.top, style.width, style.height].map((value) => Number.parseFloat(value));

describe('showLinks, for the structure of the page', () => {
  it('tells of its links by their ids, once they are in the page', async () => {
    give({ ...WEB, id: '7R' }, { ...WEB, id: '8R', url: 'nowhere' }, { ...INSIDE, id: '9R' });
    const told = vi.fn((shown: ReadonlyMap<string, HTMLElement>) => {
      expect(layer()?.contains(shown.get('7R')!)).toBe(true);
    });
    show({ shown: told });
    await vi.waitFor(() => expect(told).toHaveBeenCalledOnce());
    expect([...told.mock.calls[0][0]]).toEqual([
      ['7R', links()[0]],
      ['9R', links()[1]],
    ]);
  });

  it('tells also of a page without links, and of no page that has gone', async () => {
    give();
    const told = vi.fn();
    show({ shown: told });
    await vi.waitFor(() => expect(told).toHaveBeenCalledExactlyOnceWith(new Map()));
    show({ shown: told })();
    await pause();
    expect(told).toHaveBeenCalledOnce();
  });
});

describe('showLinks, which links', () => {
  it('shows the good ones of a file, in order, and none of the others', async () => {
    show();
    await arrived();
    expect(names()).toEqual([
      'A named place',
      'A page and a place',
      'Lower in this page',
      'A rotated page',
      'A cut page',
      'The web',
      'A letter',
      'A phone',
      'a link that begins and that ends here',
    ]);
    expect(links().map((link) => link.getAttribute('href'))).toEqual([
      '#page=30',
      '#page=20',
      '#page=1',
      '#page=5',
      '#page=6',
      'https://links.test/web',
      'mailto:reader@links.test',
      'tel:+390000',
      '#page=12',
    ]);
    expect(warned).not.toHaveBeenCalled();
  });

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'java\tscript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,1',
    'file:///c:/windows/win.ini',
    'blob:https://links.test/1',
    'ftp://links.test/',
    'vbscript:1',
    '//links.test/',
    'other.html',
    '#page=2',
    'https://links.test:443@other.test/',
    'https://:password@other.test/',
    `https://links.test/${'a'.repeat(9000)}`,
    'https://',
    '',
  ])('never shows the address %j, whatever pdf.js says of it', async (url) => {
    expect(await shownWith({ ...WEB, url, unsafeUrl: url })).toBeUndefined();
  });

  it.each([
    ['HTTP://LINKS.test/a b', 'http://links.test/a%20b'],
    [' https://links.test/\n', 'https://links.test/'],
    ['mailto:reader@links.test', 'mailto:reader@links.test'],
    ['tel:+39', 'tel:+39'],
  ])('shows the address %j as the browser reads it', async (url, href) => {
    expect((await shownWith({ ...WEB, url }))?.getAttribute('href')).toBe(href);
  });

  it('never reads what the file wrote as its address', async () => {
    const read = vi.fn(() => 'javascript:alert(1)');
    const annotation = Object.defineProperty({ ...WEB, url: undefined }, 'unsafeUrl', {
      get: read,
    });
    expect(await shownWith(annotation)).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ['a note', { ...WEB, subtype: 'Text' }],
    ['a button of a form', { ...WEB, subtype: 'Widget' }],
    ['a hidden link', { ...WEB, annotationFlags: 2 | 4 }],
    ['a link without anything', { ...WEB, url: undefined }],
    ['a named action', { ...WEB, url: undefined, action: 'NextPage' }],
    ['a name that is not there', { ...INSIDE, dest: 'nowhere' }],
    ['a page that is not there', { ...INSIDE, dest: [40, { name: 'Fit' }] }],
  ])('does not show %s', async (_, annotation) => {
    expect(await shownWith(annotation)).toBeUndefined();
  });

  it('prefers a good address to a destination, and a destination to a bad address', async () => {
    give({ ...INSIDE, url: WEB.url }, { ...INSIDE, url: 'ftp://links.test/' });
    show();
    await arrived();
    expect(links().map((link) => link.getAttribute('href'))).toEqual([WEB.url, '#page=3']);
  });

  it('adds nothing to a page without links', async () => {
    show({}, await pdf.getPage(3));
    await pause();
    expect(host.childElementCount).toBe(0);
    expect(warned).not.toHaveBeenCalled();
  });
});

describe('showLinks, the elements', () => {
  it('puts a link and its area where the file says', async () => {
    const link = (await shownWith({ ...WEB, rect: [59.5, 421, 178.5, 757.8] }))!;
    [10, 10, 20, 40].forEach((value, index) => expect(placeOf(link)[index]).toBeCloseTo(value, 2));
    expect([...link.children].map((area) => placeOf(area as HTMLElement))).toEqual([
      [0, 0, 100, 100],
    ]);
  });

  it('gives an area to each line of a link', async () => {
    show();
    await arrived();
    const areas = [...links().at(-1)!.children].map((area) => placeOf(area as HTMLElement));
    expect(areas).toHaveLength(2);
    const [[left, top, width, height], [left2, top2, width2, height2]] = areas;
    expect(left).toBeGreaterThan(50);
    expect(left + width).toBeCloseTo(100, 1);
    expect([top, height, left2, top2, height2].map(Math.round)).toEqual([0, 50, 0, 50, 50]);
    expect(width2).toBeLessThan(50);
  });

  it('turns with a page that the file turns', async () => {
    show({}, await pdf.getPage(5));
    await arrived();
    // Written at 80 from the left and 394 from the bottom, 20 high: it now goes down.
    const [left, top, width, height] = placeOf(links()[0]);
    expect(left).toBeCloseTo((394 / 842) * 100, 1);
    expect(top).toBeCloseTo((80 / 595) * 100, 1);
    expect(width).toBeCloseTo((20 / 842) * 100, 1);
    expect(height).toBeGreaterThan(width);
  });

  it('cuts what is outside the page', async () => {
    const link = (await shownWith({ ...WEB, rect: [-595, 421, 297.5, 5000] }))!;
    expect(placeOf(link).map(Math.round)).toEqual([0, 0, 50, 50]);
    expect(placeOf(link.children[0] as HTMLElement)).toEqual([0, 0, 100, 100]);
  });

  it('drops the area that is outside, and keeps the other', async () => {
    const quadPoints = [-50, 40, -10, 40, -50, 0, -10, 0, 0, 84, 60, 84, 0, 44, 60, 44];
    const link = await shownWith({ ...WEB, rect: [-50, 0, 60, 84], quadPoints });
    expect(link?.childElementCount).toBe(1);
  });

  it.each([
    ['outside the page', [600, 0, 700, 50]],
    ['without a size', [50, 50, 50, 80]],
    ['without numbers', [Number.NaN, 0, 50, 50]],
    ['endless', [-Infinity, 0, Infinity, 50]],
    ['too short', [1, 2]],
    ['missing', undefined],
  ])('does not show a link whose place is %s', async (_, rect) => {
    expect(await shownWith({ ...WEB, rect })).toBeUndefined();
  });

  it('opens an address in a new tab that knows nothing of the app', async () => {
    const link = (await shownWith(WEB))!;
    expect([link.target, link.rel, link.draggable]).toEqual([
      '_blank',
      'noopener noreferrer',
      false,
    ]);
  });
});

describe('showLinks, names', () => {
  it.each([
    [
      'the text under it',
      { overlaidText: ' Chapter\n 2 ', contentsObj: { str: 'x' } },
      'Chapter 2',
    ],
    ['the description', { overlaidText: ' \n', contentsObj: { str: ' About it ' } }, 'About it'],
    ['the address', { overlaidText: '', contentsObj: { str: ' ' } }, 'https://links.test/'],
    ['the address, when nothing is there', {}, 'https://links.test/'],
    ['no HTML', { overlaidText: '<img src=x onerror=alert(1)>' }, '<img src=x onerror=alert(1)>'],
  ])('is %s', async (_, more, name) => {
    expect((await shownWith({ ...WEB, ...more }))?.getAttribute('aria-label')).toBe(name);
    expect(host.querySelector('img')).toBeNull();
  });

  it('is what the app says of the page for a link inside the document', async () => {
    expect((await shownWith(INSIDE))?.getAttribute('aria-label')).toBe('To page 3');
  });

  it('is cut when it is long', async () => {
    const link = await shownWith({ ...WEB, overlaidText: 'a'.repeat(5000) });
    expect(link?.getAttribute('aria-label')).toBe('a'.repeat(200));
  });
});

describe('showLinks, clicks', () => {
  const click = (link: HTMLElement, type: string, init: MouseEventInit = {}) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
    link.children[0].dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('does not follow a link of a document that is closed', async () => {
    const link = (await shownWith(INSIDE))!;
    isOpen = false;
    link.click();
    expect(followed).not.toHaveBeenCalled();
  });

  it('follows a link inside the document, with Ctrl too', async () => {
    const link = (await shownWith(INSIDE))!;
    expect(click(link, 'click')).toBe(true);
    expect(click(link, 'click', { ctrlKey: true })).toBe(true);
    expect(followed.mock.calls).toEqual(
      Array.from({ length: 2 }, () => [{ index: 2, destination: INSIDE.dest }]),
    );
  });

  it('does nothing with the middle button, and leaves the others to the browser', async () => {
    const link = (await shownWith(INSIDE))!;
    expect(click(link, 'auxclick', { button: 1 })).toBe(true);
    expect(click(link, 'auxclick', { button: 2 })).toBe(false);
    expect(followed).not.toHaveBeenCalled();
  });

  it('leaves an address to the browser, or to the app', async () => {
    const link = (await shownWith(WEB))!;
    const seen: boolean[] = [];
    host.addEventListener('click', (event) => {
      seen.push(event.defaultPrevented);
      event.preventDefault();
    });
    click(link, 'click');
    expect(seen).toEqual([false]);
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('showLinks, limits', () => {
  it('shows only the first areas of a page, and says so', async () => {
    const quad = [0, 84, 60, 84, 0, 0, 60, 0];
    const two = { ...WEB, quadPoints: [...quad, ...quad] };
    const many = Array.from({ length: MAX_AREAS / 2 - 1 }, () => two);
    const resolve = vi.spyOn(pdf, 'getDestination');
    // One area is left after the first ones: too few for the next link, and nothing comes after it.
    give(...many, WEB, two, { ...INSIDE, dest: 'chapter' });
    show();
    await arrived();
    expect(links()).toHaveLength(MAX_AREAS / 2);
    expect(resolve).not.toHaveBeenCalled();
    expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('5000'));
  });

  it('says nothing when there are just as many', async () => {
    give(...Array.from({ length: MAX_AREAS }, () => WEB), { ...WEB, subtype: 'Text' });
    show();
    await arrived();
    expect(links()).toHaveLength(MAX_AREAS);
    expect(warned).not.toHaveBeenCalled();
  });

  it('shows what it knows when a destination never comes', async () => {
    give({ ...INSIDE, dest: 'chapter' }, INSIDE, WEB);
    vi.spyOn(pdf, 'getDestination').mockReturnValue(new Promise(() => undefined));
    show({ timeLimit: 100 });
    await arrived();
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['#page=3', WEB.url]);
    expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('0.1 seconds'));
  });

  it('says that the links never came, and does not show them later', async () => {
    const answer = deferred<object[]>();
    vi.spyOn(page, 'getAnnotations').mockReturnValue(answer.promise);
    show({ timeLimit: 30 });
    await vi.waitFor(() => expect(warned).toHaveBeenCalledOnce());
    answer.resolve([WEB]);
    await pause();
    expect(layer()).toBeNull();
    expect(warned).toHaveBeenCalledOnce();
  });

  it('stops counting when the links are there', async () => {
    give(WEB);
    show({ timeLimit: 200 });
    await arrived();
    await pause(300);
    expect(warned).not.toHaveBeenCalled();
  });
});

describe('showLinks, failures and the end', () => {
  it('loses only the link whose destination fails', async () => {
    give({ ...INSIDE, dest: 'chapter' }, INSIDE);
    vi.spyOn(pdf, 'getDestination').mockRejectedValue(new Error('bad'));
    show();
    await arrived();
    expect(links()).toHaveLength(1);
    expect(warned).not.toHaveBeenCalled();
  });

  it.each([
    ['later', () => Promise.reject(new Error('bad //a.b/c.pdf?token=1'))],
    [
      'at once',
      () => {
        throw new Error('bad');
      },
    ],
  ])('says that the links cannot be read, when pdf.js refuses %s', async (_, refuse) => {
    vi.spyOn(page, 'getAnnotations').mockImplementation(refuse);
    const told = vi.fn();
    show({ shown: told });
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('bad')),
    );
    expect(warned).not.toHaveBeenCalledWith(expect.stringContaining('token'));
    expect(layer()).toBeNull();
    // The structure of the page waits for them.
    expect(told).toHaveBeenCalledExactlyOnceWith(new Map());
  });

  it('removes the links', async () => {
    const remove = show();
    await arrived();
    remove();
    expect(host.childElementCount).toBe(0);
  });

  it.each([
    ['removed', (remove: () => void) => remove()],
    ['closed', () => (isOpen = false)],
  ])('does and says nothing when it was %s while it waited', async (_, end) => {
    const good = deferred<object[]>();
    const bad = deferred<object[]>();
    const read = vi.spyOn(page, 'getAnnotations');
    read.mockReturnValueOnce(good.promise).mockReturnValueOnce(bad.promise);
    read.mockReturnValue(new Promise(() => undefined));
    const told = vi.fn();
    const all = [{}, {}, { timeLimit: 30 }].map((more) => show({ shown: told, ...more }));
    all.forEach(end);
    good.resolve([WEB]);
    bad.reject(new Error('bad'));
    await pause(100);
    expect(host.childElementCount).toBe(0);
    expect(warned).not.toHaveBeenCalled();
    expect(told).not.toHaveBeenCalled();
  });

  it('does nothing when it was removed while a destination waited', async () => {
    const answer = deferred<unknown[]>();
    vi.spyOn(pdf, 'getDestination').mockReturnValue(answer.promise as never);
    const remove = show();
    await vi.waitFor(() => expect(pdf.getDestination).toHaveBeenCalled());
    remove();
    answer.resolve([1, { name: 'Fit' }]);
    await pause();
    expect(host.childElementCount).toBe(0);
  });
});

describe('showLinks, with the links that are written in the text', () => {
  const area = (left: number, top: number) => ({ left, top, right: left + 0.1, bottom: top + 0.1 });
  const written = (at: ReturnType<typeof area>, name = 'www.a.test') => ({
    written: name,
    href: 'https://www.a.test/',
    area: at,
  });
  /** Once the links of the file are there: this one is in the lower left corner, 10 % of the page. */
  async function ready(...annotations: object[]): Promise<PageLinks> {
    give(...annotations);
    const shown = vi.fn();
    const all = start({ shown });
    await vi.waitFor(() => expect(shown).toHaveBeenCalled());
    return all;
  }

  it('adds them after the others, with the same behaviour and their own name', async () => {
    const all = await ready(WEB);
    all.addWritten([written(area(0.5, 0.5)), written(area(0.2, 0.2), '\u202e')]);
    const [, first, second] = links();
    expect(first.parentElement).toBe(layer());
    expect(first).toMatchObject({
      href: 'https://www.a.test/',
      title: 'https://www.a.test/',
      ariaLabel: 'www.a.test',
      target: '_blank',
      rel: 'noopener noreferrer',
      draggable: false,
    });
    expect(placeOf(first)).toEqual([50, 50, expect.closeTo(10), expect.closeTo(10)]);
    expect(placeOf(first.querySelector('span')!)).toEqual([0, 0, 100, 100]);
    expect(second.ariaLabel).toBe('https://www.a.test/');
  });

  it('gives a title to a link of the file that goes to the web, and to no other', async () => {
    await ready({ ...WEB, url: 'https://BANK.test' }, INSIDE);
    expect(links().map(({ title }) => title)).toEqual(['https://bank.test/', '']);
  });

  it('leaves out those that touch a link of the file', async () => {
    const all = await ready(WEB);
    all.addWritten([
      written(area(0.05, 0.85), 'over it'),
      written(area(0.05, 0.7), 'above it'),
      written(area(0.2, 0.9), 'beside it'),
    ]);
    expect(names().slice(1)).toEqual(['above it', 'beside it']);
  });

  it('leaves the focus on a link of the file', async () => {
    const all = await ready(WEB);
    links()[0].focus();
    all.addWritten([written(area(0.5, 0.5))]);
    expect(links()).toHaveLength(2);
    expect(document.activeElement).toBe(links()[0]);
  });

  it('leaves out two addresses that are one over the other, for nobody knows which one is seen', async () => {
    const all = await ready();
    const other = (left: number, top: number) => ({
      ...written(area(left, top), 'another'),
      href: 'https://www.b.test/',
    });
    all.addWritten([written(area(0.5, 0.5), 'under'), other(0.52, 0.52), other(0.2, 0.2)]);
    expect(names()).toEqual(['another']);
    all.removeWritten();
    // The letters of a bold text are often drawn twice.
    all.addWritten([written(area(0.5, 0.5)), written(area(0.501, 0.5))]);
    expect(links()).toHaveLength(1);
    all.removeWritten();
    // Two lines that are close touch.
    all.addWritten([written(area(0.5, 0.5)), other(0.5, 0.58)]);
    expect(links()).toHaveLength(2);
  });

  it('makes the layer for them alone, and takes it away with them', async () => {
    const all = await ready();
    expect(layer()).toBeNull();
    all.addWritten([]);
    expect(layer()).toBeNull();
    all.addWritten([written(area(0, 0))]);
    expect(links()).toHaveLength(1);
    expect(all.removeWritten()).toBe(false);
    expect(host.childElementCount).toBe(0);
    all.addWritten([written(area(0, 0))]);
    links()[0].focus();
    expect(all.removeWritten()).toBe(true);
    all.addWritten([written(area(0, 0))]);
    all.remove();
    expect(host.childElementCount).toBe(0);
  });

  it('does not say that the focus was on one of them when it was on a link of the file', async () => {
    const all = await ready(WEB);
    all.addWritten([written(area(0.5, 0.5))]);
    links()[0].focus();
    expect(all.removeWritten()).toBe(false);
    expect(links()).toHaveLength(1);
  });

  it('counts the areas of the file first, up to the limit of the page', async () => {
    const all = await ready(...Array.from({ length: MAX_AREAS - 1 }, () => WEB));
    all.addWritten([written(area(0.5, 0.5)), written(area(0.7, 0.7))]);
    expect(links()).toHaveLength(MAX_AREAS);
    expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('more than 5000'));
  });
});
