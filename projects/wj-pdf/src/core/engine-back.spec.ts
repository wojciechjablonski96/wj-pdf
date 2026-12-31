import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { textPages } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';

const LINKS = '/wj-test/links.pdf';
const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  vi.restoreAllMocks();
  hosts.splice(0).forEach((host) => host.unmount());
});

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: LINKS, ...inputs });
  host.mount();
  await host.until(() => expect(host.told('loaded')).toHaveLength(1));
  await settled(host);
  return host;
}

async function scrolledTo(host: EngineHost, top: number): Promise<void> {
  host.scroller.scrollTop = top;
  await settled(host);
}

const documentOf = (host: EngineHost) =>
  (host.engine as unknown as { document: () => PDFDocumentProxy }).document();
const pageOf = (host: EngineHost) => host.engine.readerPlace()?.page;

async function linkOf(host: EngineHost, name: string): Promise<HTMLAnchorElement> {
  const find = () =>
    host.host(1)?.querySelector<HTMLAnchorElement>(`.wj-pdf-links > a[aria-label="${name}"]`);
  await host.until(() => expect(find()).toBeTruthy());
  return find()!;
}

/** The pages do not come any more, except when the test wants. */
function heldPages(host: EngineHost) {
  const answer = deferred<PDFPageProxy>();
  vi.spyOn(documentOf(host), 'getPage').mockReturnValue(answer.promise);
  return answer;
}

describe('Engine, the place of the reader', () => {
  it('is null until the document is ready, and when it goes away', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.give({ src: LINKS, page: 7 });
    expect(host.engine.readerPlace()).toBeNull();
    host.mount();
    expect(host.engine.readerPlace()).toBeNull();
    await host.until(() => expect(host.engine.readerPlace()).toEqual({ page: 7, position: 0 }));
    host.give({ src: null });
    expect(host.engine.readerPlace()).toBeNull();
  });

  it('is what goTo needs to come back', async () => {
    const host = await opened();
    await scrolledTo(host, 3333);
    const { page, position } = host.engine.readerPlace()!;
    await scrolledTo(host, 200);
    host.engine.goTo(page, position);
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - 3333)).toBeLessThanOrEqual(2);
  });

  it('is the same object until the reader moves', async () => {
    const host = await opened();
    await scrolledTo(host, 1500);
    const place = host.engine.readerPlace();
    host.resize(600, 500);
    host.give({ wheelZoom: false });
    await settled(host);
    expect(host.engine.readerPlace()).toBe(place);
  });
});

describe('Engine, going back', () => {
  it('has nowhere to go at first, and changes nothing', async () => {
    const host = await opened();
    await scrolledTo(host, 500);
    expect(host.engine.canGoBack()).toBe(false);
    expect(host.engine.back()).toBe(false);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(500);
  });

  it('goes to where the reader pressed a link, also at another zoom', async () => {
    const host = await opened();
    await scrolledTo(host, 120);
    // Of the page: the space above it does not grow.
    const line = (120 - 16) / host.engine.effectiveZoom();
    (await linkOf(host, 'A named place')).click();
    await host.until(() => expect(pageOf(host)).toBe(30));
    expect(host.engine.canGoBack()).toBe(true);
    host.give({ zoom: 2 });
    await settled(host);
    expect(host.engine.back()).toBe(true);
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - (16 + line * 2))).toBeLessThanOrEqual(2);
    expect(host.engine.canGoBack()).toBe(false);
  });

  it('counts a scroll whose event is still on its way', async () => {
    const host = await opened();
    const link = await linkOf(host, 'A named place');
    const page = await documentOf(host).getPage(30);
    const { resolve } = heldPages(host);
    link.click();
    host.scroller.scrollTop = 90;
    // The browser tells the scroll with the next frame.
    resolve(page);
    await host.until(() => expect(pageOf(host)).toBe(30));
    await settled(host);
    expect(host.engine.back()).toBe(true);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(90);
  });

  it('only stops a link that is on its way', async () => {
    const host = await opened();
    const link = await linkOf(host, 'A named place');
    const page = await documentOf(host).getPage(30);
    const { resolve } = heldPages(host);
    link.click();
    expect(host.engine.canGoBack()).toBe(true);
    expect(host.engine.back()).toBe(true);
    expect(host.engine.canGoBack()).toBe(false);
    resolve(page);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
  });

  it('has nothing to stop when the reader has scrolled meanwhile', async () => {
    const host = await opened();
    const link = await linkOf(host, 'A named place');
    heldPages(host);
    link.click();
    await scrolledTo(host, 400);
    expect(host.engine.canGoBack()).toBe(false);
  });

  it('comes back from the start of a page that does not come in time', async () => {
    const host = await opened();
    const link = await linkOf(host, 'A named place');
    heldPages(host);
    link.click();
    await host.until(() => expect(pageOf(host)).toBe(30));
    expect(host.engine.back()).toBe(true);
    await settled(host);
    expect(host.scroller.scrollTop).toBe(0);
  });

  it('gives the focus to the page only when it was in the pages', async () => {
    const host = await opened();
    const link = await linkOf(host, 'A named place');
    link.focus();
    link.click();
    await host.until(() => expect(host.host(30)?.contains(document.activeElement)).toBe(true));
    host.engine.back();
    await host.until(() => expect(document.activeElement).toBe(host.host(1)));

    host.engine.goTo(20, 0, { remember: true });
    await settled(host);
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    host.engine.back();
    await settled(host);
    expect(document.activeElement).toBe(button);
    button.remove();
  });
});

describe('Engine, going back from a goTo', () => {
  it('is only for the one that is remembered', async () => {
    const host = await opened();
    host.engine.goTo(10);
    host.give({ page: 12 });
    await settled(host);
    expect(host.engine.canGoBack()).toBe(false);
    host.engine.goTo(40, 0.5, { remember: true });
    await settled(host);
    expect(host.engine.back()).toBe(true);
    await settled(host);
    expect(pageOf(host)).toBe(12);
  });

  it('is not for a document that is not there yet', async () => {
    const host = new EngineHost();
    hosts.push(host);
    host.give({ src: LINKS });
    host.engine.goTo(5, 0, { remember: true });
    host.mount();
    host.engine.goTo(6, 0, { remember: true });
    await host.until(() => expect(pageOf(host)).toBe(6));
    expect(host.engine.canGoBack()).toBe(false);
  });

  it('forgets the places with the document', async () => {
    const host = await opened();
    host.engine.goTo(10, 0, { remember: true });
    expect(host.engine.canGoBack()).toBe(true);
    host.give({ src: '/wj-test/fifty.pdf' });
    expect(host.engine.canGoBack()).toBe(false);
    await host.until(() => expect(host.told('loaded')).toHaveLength(2));
    expect(host.engine.back()).toBe(false);
  });
});

describe('Engine, going back from the outline and from a search', () => {
  const FILE = textPages(
    Array.from({ length: 30 }, (_, i) => [
      [i % 10 === 9 ? 'a needle' : 'nothing', '10 0 0 10 40 400'] as [string, string],
    ]),
  );

  it('goes to where the reader was before an entry', async () => {
    const host = await opened({ src: FILE });
    vi.spyOn(documentOf(host), 'getOutline').mockResolvedValue([
      { title: 'later', dest: [19, { name: 'Fit' }], items: [] },
    ] as never);
    const { outline } = host.engine;
    outline.load();
    await host.until(() => expect(outline.entries()).toHaveLength(1));
    await scrolledTo(host, 700);
    outline.goTo(outline.entries()[0]);
    expect(host.engine.canGoBack()).toBe(true);
    await host.until(() => expect(pageOf(host)).toBe(20));
    host.engine.back();
    await settled(host);
    expect(host.scroller.scrollTop).toBe(700);
  });

  it('goes to where the reader was before the first hit, and not before each one', async () => {
    const host = await opened({ src: FILE });
    const { search } = host.engine;
    await scrolledTo(host, 700);
    search.query.set('needle');
    for (const page of [10, 20, 30]) {
      search.next();
      await host.until(() => expect(Math.abs(pageOf(host)! - page)).toBeLessThanOrEqual(1));
      await settled(host);
    }
    host.engine.back();
    await settled(host);
    expect(host.scroller.scrollTop).toBe(700);
    expect(host.engine.canGoBack()).toBe(false);
  });

  it('counts two searches when the query was emptied between them', async () => {
    const host = await opened({ src: FILE });
    const { search } = host.engine;
    const find = async (page: number) => {
      search.query.set('needle');
      search.next();
      if (page > 10) {
        // The new search begins at the last hit, where the reader still is.
        search.next();
      }
      await host.until(() => expect(Math.abs(pageOf(host)! - page)).toBeLessThanOrEqual(1));
      await settled(host);
    };
    await find(10);
    const top = host.scroller.scrollTop;
    search.query.set('');
    await settled(host);
    await find(20);
    host.engine.back();
    await settled(host);
    expect(Math.abs(host.scroller.scrollTop - top)).toBeLessThanOrEqual(2);
    expect(host.engine.canGoBack()).toBe(true);
  });

  it('has nothing to stop any more when there is no hit', async () => {
    const host = await opened({ src: FILE });
    const { search } = host.engine;
    search.query.set('not there');
    search.next();
    expect(host.engine.canGoBack()).toBe(true);
    await host.until(() => expect(search.status()).toBe('done'));
    expect(host.engine.canGoBack()).toBe(false);
  });
});
