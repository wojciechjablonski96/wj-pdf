import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { textPages } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';

/** The space above each page, and the sides of a page, in CSS pixels. */
const SPACE = 16;
const WIDTH = 800;
const HEIGHT = (800 * 96) / 72;
const WINDOW = 700;
const HITS = ['wj-pdf-hit', 'wj-pdf-current-hit'];

type Line = readonly [string, string];
const at = (x: number, y: number) => `10 0 0 10 ${x} ${y}`;
/** The needles are at the top of page 1, in the middle of page 5 and at the end of page 9. */
const NEEDLES: Readonly<Record<number, Line>> = {
  1: ['a needle', at(40, 780)],
  5: ['a needle', at(400, 400)],
  9: ['a needle', at(40, 10)],
};
const PAGES = Array.from({ length: 12 }, (_, i): Line[] => [
  [`Page ${i + 1}`, at(40, 700)],
  ...(NEEDLES[i + 1] ? [NEEDLES[i + 1]] : []),
]);

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  hosts.splice(0).forEach((host) => host.unmount());
  // Nothing of a viewer that went away stays.
  expect(HITS.map((name) => CSS.highlights.has(name))).toEqual([false, false]);
});

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

async function opened(inputs: Partial<EngineInputs> = {}, pages = PAGES): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: textPages(pages), ...inputs });
  host.mount();
  await host.until(() => expect(host.told('loaded')).toHaveLength(1));
  await settled(host);
  return host;
}

async function searched(host: EngineHost, query = 'needle'): Promise<void> {
  host.engine.search.query.set(query);
  await host.until(() => expect(host.engine.search.status()).toBe('done'));
}

/** Asks for the next hit, and waits until the reader is there and its text is marked. */
async function next(host: EngineHost, move: 'next' | 'previous' = 'next'): Promise<void> {
  host.engine.search[move]();
  const page = host.engine.search.hits()[host.engine.search.current()!].page;
  await host.until(() => {
    const [range] = rangesOf(host, 'wj-pdf-current-hit');
    expect(range && host.host(page)?.contains(range.startContainer)).toBe(true);
  });
  await settled(host);
}

/** The page that was announced last. */
const lastPage = (host: EngineHost) => host.told('pageChanged').at(-1);

/** What is marked in a viewer. */
function rangesOf(host: EngineHost, name: string): StaticRange[] {
  const ranges = [...(CSS.highlights.get(name) ?? [])] as StaticRange[];
  return ranges.filter(({ startContainer }) => host.content.contains(startContainer));
}

function textOf(range: StaticRange): string {
  const live = document.createRange();
  live.setStart(range.startContainer, range.startOffset);
  live.setEnd(range.endContainer, range.endOffset);
  return live.toString();
}

/** Where the current hit is, in the window of its viewer. */
function currentIn(host: EngineHost): { readonly x: number; readonly y: number } {
  const [range] = rangesOf(host, 'wj-pdf-current-hit');
  const live = document.createRange();
  live.setStart(range.startContainer, range.startOffset);
  live.setEnd(range.endContainer, range.endOffset);
  const [box, frame] = [live.getBoundingClientRect(), host.scroller.getBoundingClientRect()];
  return {
    x: (box.left + box.right) / 2 - frame.left,
    y: (box.top + box.bottom) / 2 - frame.top,
  };
}

describe('Engine, showing a hit', () => {
  it('brings each one to the middle of the window, as far as the document goes', async () => {
    const host = await opened();
    await searched(host);
    expect(host.scroller.scrollTop).toBe(0);
    await next(host);
    // Nothing is above the first lines.
    expect(host.scroller.scrollTop).toBe(0);
    await next(host);
    expect(currentIn(host).y).toBeCloseTo(WINDOW / 2, -1);
    await next(host);
    expect(currentIn(host).y).toBeCloseTo(WINDOW / 2, -1);
    expect(host.engine.search.current()).toBe(2);
    await next(host);
    expect(host.scroller.scrollTop).toBe(0);
  });

  it.each([90, 180, 270] as const)('finds it in a page turned by %i', async (rotation) => {
    const host = await opened({ rotation });
    await searched(host);
    await next(host);
    await next(host);
    expect(currentIn(host).y).toBeCloseTo(WINDOW / 2, -1);
  });

  it('does not move when it is near the middle already', async () => {
    const lines: Line[] = [600, 580, 560].map((y) => ['needle', at(40, y)]);
    const host = await opened({}, [lines, []]);
    await searched(host);
    await next(host);
    const { scrollTop } = host.scroller;
    await next(host);
    await next(host);
    expect(host.scroller.scrollTop).toBe(scrollTop);
    expect(host.engine.search.current()).toBe(2);
  });

  it('stays on its page when the whole document is in the window', async () => {
    const host = await opened({ zoom: 0.25 }, PAGES.slice(0, 2));
    expect(host.scroller.scrollHeight).toBe(host.scroller.clientHeight);
    await searched(host, 'page 1');
    await next(host);
    expect(lastPage(host) ?? 1).toBe(1);
  });

  it('goes to the last lines of the document', async () => {
    const host = await opened({}, [[], [['needle', at(40, 5)]]]);
    await searched(host);
    await next(host);
    const { scrollTop, scrollHeight } = host.scroller;
    expect(scrollHeight - scrollTop - WINDOW).toBeLessThan(1);
    expect(lastPage(host)).toBe(2);
  });

  it('shows the whole page of the hit when the zoom fits a page', async () => {
    const host = await opened({ zoom: 'page-fit' });
    await searched(host);
    await next(host);
    await next(host);
    expect(lastPage(host)).toBe(5);
    expect(host.told('pageChanged')).toEqual([5]);
  });

  it('is seen in a grid whose zoom fits page 1, on a page that is higher than the window', async () => {
    const file = new TextDecoder('latin1').decode(textPages([[], [['needle', at(40, 5)]]]));
    const src = Uint8Array.from(file.replace('600 800', '600 080'), (byte) => byte.charCodeAt(0));
    const host = await opened({ src, zoom: 'page-fit', scroll: 'wrapped' });
    await searched(host);
    await next(host);
    const { y } = currentIn(host);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(WINDOW);
  });

  it('brings it into the window in a row, up and down and from the side', async () => {
    const host = await opened({ zoom: 4, scroll: 'horizontal' });
    await searched(host);
    await next(host);
    await next(host);
    const { x, y } = currentIn(host);
    expect([x > 0 && x < WINDOW, y > 0 && y < WINDOW]).toEqual([true, true]);
  });

  it('brings it into the window from the side too', async () => {
    const host = await opened({ zoom: 4 });
    await searched(host);
    await next(host);
    expect(host.scroller.scrollLeft).toBe(0);
    await next(host);
    const { x, y } = currentIn(host);
    expect(x).toBeCloseTo(host.scroller.clientWidth / 2, -1);
    expect(Math.abs(y - WINDOW / 2)).toBeLessThan(20);
  });

  it('leaves the side of a page that is in the window', async () => {
    const host = await opened();
    await searched(host);
    await next(host);
    await next(host);
    expect(WIDTH).toBeLessThan(host.scroller.clientWidth);
    expect(host.scroller.scrollLeft).toBe(0);
  });

  it('knows the size of a page that was never in the DOM', async () => {
    const host = await opened();
    await searched(host, 'page 12');
    await next(host);
    const top = 11 * (HEIGHT + SPACE) + SPACE + ((800 - 705) * 96) / 72;
    expect(host.scroller.scrollTop).toBeCloseTo(top - WINDOW / 2, -1);
  });

  it('goes to the page when its text does not come in time', async () => {
    const host = await opened();
    await searched(host);
    vi.spyOn(documentOf(host), 'getPage').mockReturnValue(deferred<PDFPageProxy>().promise);
    host.engine.search.next();
    host.engine.search.next();
    await host.until(() => expect(lastPage(host)).toBe(5));
    await settled(host);
    expect(host.scroller.scrollTop).toBeCloseTo(4 * (HEIGHT + SPACE), -1);
  });

  it('does not go to a hit of the old query', async () => {
    const host = await opened();
    await searched(host);
    const answer = deferred<PDFPageProxy>();
    const page = await documentOf(host).getPage(9);
    vi.spyOn(documentOf(host), 'getPage').mockReturnValue(answer.promise);
    host.engine.search.previous();
    host.engine.search.query.set('page');
    host.sync();
    answer.resolve(page);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
  });

  it.each([
    ['scrolls', (host: EngineHost) => host.scroller.scrollTo(0, 3000), 3000],
    ['goes to a page', (host: EngineHost) => host.give({ page: 3 }), 2 * (HEIGHT + SPACE)],
  ])('leaves a reader who %s meanwhile', async (_, move, top) => {
    const host = await opened();
    await searched(host);
    const answer = deferred<PDFPageProxy>();
    const page = await documentOf(host).getPage(1);
    vi.spyOn(documentOf(host), 'getPage').mockReturnValue(answer.promise);
    host.engine.search.previous();
    move(host);
    await settled(host);
    answer.resolve(page);
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(SPACE + 1);
  });
});

/** The document that the engine has open. */
function documentOf(host: EngineHost): PDFDocumentProxy {
  return (host.engine as unknown as { document(): PDFDocumentProxy }).document();
}

describe('Engine, marking the hits', () => {
  it('marks them in the pages that are in the DOM, and the current one apart', async () => {
    const lines: Line[] = [
      ['a needle, a Needle', at(40, 700)],
      ['need', at(40, 600)],
    ];
    const host = await opened({}, [lines, lines]);
    await searched(host);
    await host.until(() => expect(rangesOf(host, 'wj-pdf-hit')).toHaveLength(4));
    expect(rangesOf(host, 'wj-pdf-hit').map(textOf)).toEqual([
      'needle',
      'Needle',
      'needle',
      'Needle',
    ]);
    expect(rangesOf(host, 'wj-pdf-current-hit')).toEqual([]);
    await next(host);
    expect(rangesOf(host, 'wj-pdf-hit')).toHaveLength(3);
    host.engine.search.highlightAll.set(false);
    host.sync();
    expect(rangesOf(host, 'wj-pdf-hit')).toEqual([]);
    expect(rangesOf(host, 'wj-pdf-current-hit').map(textOf)).toEqual(['needle']);
    host.engine.search.query.set('');
    host.sync();
    expect(HITS.map((name) => CSS.highlights.has(name))).toEqual([false, false]);
  });

  it('marks a hit over two lines', async () => {
    const host = await opened({}, [
      [
        ['one nee-', at(40, 700)],
        ['dle here', at(40, 685)],
      ],
    ]);
    await searched(host);
    await next(host);
    expect(rangesOf(host, 'wj-pdf-current-hit').map(textOf)).toEqual(['nee-dle']);
  });

  it('marks a hit that ends with a line', async () => {
    const host = await opened({}, [
      [
        ['one COVID-', at(40, 700)],
        ['19 here', at(40, 685)],
      ],
    ]);
    await searched(host, 'covid-');
    await next(host);
    expect(rangesOf(host, 'wj-pdf-current-hit').map(textOf)).toEqual(['COVID-']);
  });

  it('marks again a page that comes back', async () => {
    const host = await opened();
    await searched(host);
    await host.until(() => expect(rangesOf(host, 'wj-pdf-hit')).toHaveLength(1));
    host.give({ page: 12 });
    await settled(host);
    expect(rangesOf(host, 'wj-pdf-hit')).toHaveLength(0);
    host.give({ page: 1 });
    await host.until(() => expect(rangesOf(host, 'wj-pdf-hit')).toHaveLength(1));
  });

  it('leaves the marks of another viewer', async () => {
    const [first, second] = [await opened(), await opened()];
    await searched(first);
    await searched(second);
    await second.until(() => expect(rangesOf(second, 'wj-pdf-hit')).toHaveLength(1));
    await first.until(() => expect(rangesOf(first, 'wj-pdf-hit')).toHaveLength(1));
    hosts.splice(0, 1)[0].unmount();
    expect(CSS.highlights.get('wj-pdf-hit')?.size).toBe(1);
    expect(rangesOf(second, 'wj-pdf-hit')).toHaveLength(1);
  });

  it('forgets everything with the document', async () => {
    const host = await opened();
    await searched(host);
    await next(host);
    host.give({ src: null });
    host.sync();
    expect(host.engine.search.status()).toBe('idle');
    expect(host.engine.search.hits()).toEqual([]);
    expect(HITS.map((name) => CSS.highlights.has(name))).toEqual([false, false]);
  });

  it('works without the marks in an old browser', async () => {
    vi.stubGlobal('Highlight', undefined);
    const host = await opened();
    await searched(host);
    host.engine.search.next();
    host.engine.search.next();
    await host.until(() => expect(lastPage(host)).toBeGreaterThan(3));
  });
});
