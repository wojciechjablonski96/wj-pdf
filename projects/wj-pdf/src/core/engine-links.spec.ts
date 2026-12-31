import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { EngineInputs } from './engine';

const LINKS = '/wj-test/links.pdf';
const OTHER = '/wj-test/fifty.pdf';
/** The space above each page, and an A4 page in CSS pixels. */
const SPACE = 16;
const HEIGHT = (842 * 96) / 72;
const warned = vi.fn<(message: string) => void>();

const hosts: EngineHost[] = [];
const others: HTMLElement[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  hosts.splice(0).forEach((host) => host.unmount());
  others.splice(0).forEach((other) => other.remove());
  warned.mockReset();
});

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

/** Opens the document of links, and waits for those of a page, from 1. */
async function opened(inputs: Partial<EngineInputs> = {}, page = 1): Promise<EngineHost> {
  const host = new EngineHost(undefined, warned);
  hosts.push(host);
  host.give({ src: LINKS, page, ...inputs });
  host.mount();
  await host.until(() => expect(linksOf(host, page)).not.toHaveLength(0));
  await settled(host);
  return host;
}

const linksOf = (host: EngineHost, page = 1) => [
  ...(host.host(page)?.querySelectorAll<HTMLAnchorElement>('.wj-pdf-links > a') ?? []),
];
const linkOf = (host: EngineHost, name: string, page = 1) =>
  linksOf(host, page).find((link) => link.ariaLabel === name)!;
const topOf = (page: number, position = 0) => (page - 1) * (HEIGHT + SPACE) + position * HEIGHT;

/** The pages do not come any more, except when the test wants. */
function heldPages(host: EngineHost) {
  const answer = deferred<PDFPageProxy>();
  const getPage = vi.spyOn(documentOf(host), 'getPage').mockReturnValue(answer.promise);
  return { ...answer, getPage };
}

describe('Engine, following a link', () => {
  it.each([
    ['A named place', 30, 0.5],
    ['A page and a place', 20, 0.25],
    ['Lower in this page', 1, 0.5],
    ['a link that begins and that ends here', 12, 0],
  ])('goes where %j says', async (name, page, position) => {
    const host = await opened();
    linkOf(host, name).click();
    await host.until(() =>
      expect(Math.abs(host.scroller.scrollTop - topOf(page, position))).toBeLessThan(2),
    );
    await settled(host);
    expect(host.engine.effectiveZoom()).toBe(1);
    expect(host.told('pageChanged')).toEqual(page === 1 ? [] : [page]);
    expect(warned).not.toHaveBeenCalled();
  });

  it('goes to the start of a page that does not come in a second, and stays there', async () => {
    const host = await opened();
    const page = await pageOfLink(host);
    const { resolve } = heldPages(host);
    const start = performance.now();
    linkOf(host, 'A named place').click();
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
    await host.until(() => expect(host.told('pageChanged')).toEqual([30]));
    expect(performance.now() - start).toBeGreaterThan(950);
    const top = host.scroller.scrollTop;
    resolve(page);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(top);
  });

  it('goes at once to the start of a page that fails', async () => {
    const host = await opened();
    vi.spyOn(documentOf(host), 'getPage').mockRejectedValue(new Error('no page'));
    const start = performance.now();
    linkOf(host, 'A named place').click();
    await host.until(() => expect(host.told('pageChanged')).toEqual([30]));
    expect(performance.now() - start).toBeLessThan(900);
  });

  it.each([
    [
      'the reader scrolls',
      async (host: EngineHost) => {
        host.scroller.scrollTop = 300;
        await settled(host);
      },
      300,
    ],
    ['the app goes somewhere', async (host: EngineHost) => host.engine.goTo(3), topOf(3)],
    ['the app gives a page', async (host: EngineHost) => host.give({ page: 3 }), topOf(3)],
  ])('forgets a click that waits when %s', async (_, change, top) => {
    const host = await opened();
    const page = await pageOfLink(host);
    const { resolve } = heldPages(host);
    linkOf(host, 'A named place').click();
    await frames(1);
    await change(host);
    resolve(page);
    await settled(host);
    await pause(1100);
    host.sync();
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(10);
  });

  it('forgets a click that waits when another link is clicked', async () => {
    const host = await opened();
    const page = await pageOfLink(host);
    const { getPage } = heldPages(host);
    linkOf(host, 'A named place').click();
    getPage.mockResolvedValue(page);
    linkOf(host, 'a link that begins and that ends here').click();
    await host.until(() => expect(host.told('pageChanged')).toEqual([12]));
    await pause(1100);
    host.sync();
    expect(host.told('pageChanged')).toEqual([12]);
  });

  it('forgets a click that waits when the document changes', async () => {
    const host = await opened();
    const { getPage } = heldPages(host);
    linkOf(host, 'A named place').click();
    getPage.mockRestore();
    host.give({ src: OTHER });
    await host.until(() => expect(host.engine.pageCount()).toBe(50));
    await pause(1100);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
    expect(host.told('pageChanged')).toEqual([]);
  });

  it('keeps a click that waits through a zoom', async () => {
    const host = await opened();
    heldPages(host);
    linkOf(host, 'A named place').click();
    host.give({ zoom: 2 });
    await settled(host);
    await host.until(() => expect(host.told('pageChanged')).toEqual([30]));
  });
});

describe('Engine, following a link on turned pages', () => {
  /** The place where the target is on its page, from 0 to 1, near the lower edge of the window. */
  async function isNearTheEnd(host: EngineHost, page: number, position: number): Promise<void> {
    await host.until(() => {
      const box = host.host(page)!.getBoundingClientRect();
      const window = host.scroller.getBoundingClientRect();
      const isAbove = position * box.height <= window.height - 2 * SPACE;
      // The page is always the current one: a target too high on it shows its start.
      const seen = isAbove
        ? box.top - window.top - SPACE
        : box.top + position * box.height - (window.bottom - SPACE);
      expect(Math.abs(seen)).toBeLessThan(2);
    });
    await settled(host);
    expect(host.told('pageChanged')).toEqual(page === 1 ? [] : [page]);
  }

  it.each([
    [180, 'A named place', 30, 0.5],
    [180, 'A page and a place', 20, 0.75],
    [180, 'Lower in this page', 1, 0.5],
    [270, 'A named place', 30, 1],
    [270, 'A page and a place', 20, 1 - 40 / 595],
    // Pages of another size, that nobody has seen yet.
    [180, 'A rotated page', 5, 0.5],
    [180, 'A cut page', 6, 321 / 642],
    [270, 'A cut page', 6, 485 / 495],
  ] as const)('at %i shows what is above the target of %j', async (rotation, name, page, place) => {
    const host = await opened({ rotation, zoom: 1.5 });
    linkOf(host, name).click();
    await isNearTheEnd(host, page, place);
  });

  it('at 90 goes where the target is, as on a page that is not turned', async () => {
    const host = await opened({ rotation: 90 });
    linkOf(host, 'A page and a place').click();
    await host.until(() => expect(host.told('pageChanged')).toEqual([20]));
    await settled(host);
    const width = (595 * 96) / 72;
    const top = 19 * (width + SPACE) + (40 / 595) * width;
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThan(2);
  });

  it.each([90, 270] as const)('at %i goes to the start without a height', async (rotation) => {
    const host = await opened({ rotation });
    host.scroller.scrollTop = 300;
    await settled(host);
    linkOf(host, 'Lower in this page').click();
    await host.until(() => expect(host.scroller.scrollTop).toBe(0));
  });

  it.each([
    ['A page and a place', 20],
    ['A rotated page', 5],
    ['A cut page', 6],
  ])('shows the whole page of %j with page fit', async (name, page) => {
    const host = await opened({ rotation: 180, zoom: 'page-fit' });
    linkOf(host, name).click();
    await isNearTheEnd(host, page, 0);
    const box = host.host(page)!.getBoundingClientRect();
    expect(Math.min(700 - box.height, host.scroller.clientWidth - box.width)).toBeCloseTo(32, 0);
  });

  it('counts with the rotation of when the page arrives', async () => {
    const host = await opened({ zoom: 1.5 });
    const page = await documentOf(host).getPage(20);
    const { resolve } = heldPages(host);
    linkOf(host, 'A page and a place').click();
    host.give({ rotation: 180 });
    await settled(host);
    resolve(page);
    await isNearTheEnd(host, 20, 0.75);
  });

  it('is at the right place when the page arrives while the viewer is hidden', async () => {
    const host = await opened({ rotation: 180 });
    const page = await documentOf(host).getPage(20);
    const { resolve } = heldPages(host);
    linkOf(host, 'A page and a place').click();
    host.scroller.style.display = 'none';
    await settled(host);
    resolve(page);
    await settled(host);
    host.scroller.style.display = '';
    await isNearTheEnd(host, 20, 0.75);
  });
});

describe('Engine, the focus', () => {
  const focusLink = (host: EngineHost, name = 'A named place') => {
    linkOf(host, name).focus();
    expect(document.activeElement).toBe(linkOf(host, name));
  };
  const leave = async (host: EngineHost) => {
    host.engine.goTo(30);
    await host.until(() => expect(host.host(1)).toBeUndefined());
  };

  it('goes to the page where a link leads, and does not scroll', async () => {
    const host = await opened();
    focusLink(host);
    linkOf(host, 'A named place').click();
    await host.until(() => expect(host.host(1)).toBeUndefined());
    expect(document.activeElement).toBe(host.host(30));
    expect(Math.abs(host.scroller.scrollTop - topOf(30, 0.5))).toBeLessThan(2);
    // Only once: then the reader may take it away.
    host.host(30)!.blur();
    await settled(host);
    host.engine.goTo(1);
    await host.until(() => expect(host.host(30)).toBeUndefined());
    expect(document.activeElement).toBe(document.body);
  });

  it('goes to the page also when it is the same one', async () => {
    const host = await opened();
    focusLink(host);
    linkOf(host, 'Lower in this page').click();
    await settled(host);
    expect(document.activeElement).toBe(host.host(1));
  });

  it('does not go to the page of a link when the app has gone to another', async () => {
    const host = await opened();
    focusLink(host);
    const page = await pageOfLink(host);
    const answer = heldPages(host);
    linkOf(host, 'A named place').click();
    host.engine.goTo(2);
    answer.resolve(page);
    await settled(host);
    expect(document.activeElement).toBe(linkOf(host, 'A named place'));
  });

  it('goes to the scroller when its page leaves without a link', async () => {
    const host = await opened();
    focusLink(host);
    await leave(host);
    expect(document.activeElement).toBe(host.scroller);
  });

  it('goes to the scroller when only the links leave', async () => {
    const host = await opened();
    await host.until(() => expect(host.host(1)?.querySelector('.wj-pdf-text')).not.toBeNull());
    document.getSelection()?.selectAllChildren(host.host(1)!.querySelector('.wj-pdf-text')!);
    await settled(host);
    focusLink(host);
    host.engine.goTo(30);
    await host.until(() => expect(linksOf(host)).toHaveLength(0));
    expect(host.host(1)).toBeDefined();
    expect(document.activeElement).toBe(host.scroller);
  });

  it('is not taken from the app, nor when the reader took it away', async () => {
    const host = await opened();
    const button = document.body.appendChild(document.createElement('button'));
    others.push(button);
    focusLink(host);
    button.focus();
    await leave(host);
    expect(document.activeElement).toBe(button);

    host.engine.goTo(1);
    await host.until(() => expect(linksOf(host)).not.toHaveLength(0));
    focusLink(host);
    linkOf(host, 'A named place').blur();
    await settled(host);
    await leave(host);
    expect(document.activeElement).toBe(document.body);
  });

  it('stays where it is while the reader is in another window', async () => {
    const host = await opened();
    // What a browser does then: `focusout`, and `:focus` matches nothing, but `activeElement` stays.
    const visitAnotherWindow = async () => {
      const matches = vi.spyOn(Element.prototype, 'matches').mockReturnValue(false);
      document.activeElement!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await Promise.resolve();
      matches.mockRestore();
    };
    focusLink(host);
    await visitAnotherWindow();
    await leave(host);
    expect(document.activeElement).toBe(host.scroller);
  });

  it('leaves the links above the window with one Tab, while it is attached', async () => {
    const host = await opened();
    const press = () => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      host.scroller.dispatchEvent(event);
    };
    host.scroller.scrollTop = 600;
    host.scroller.focus();
    press();
    expect(linkOf(host, 'A named place').tabIndex).toBe(-1);
    linkOf(host, 'A named place').focus();
    expect(linkOf(host, 'A named place').tabIndex).toBe(0);
  });
});

/** A real page, for the tests that give it late. */
function pageOfLink(host: EngineHost): Promise<PDFPageProxy> {
  return documentOf(host).getPage(30);
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** The document of the engine, which nobody sees outside. */
function documentOf(host: EngineHost): PDFDocumentProxy {
  return (host.engine as unknown as { document(): PDFDocumentProxy }).document();
}
