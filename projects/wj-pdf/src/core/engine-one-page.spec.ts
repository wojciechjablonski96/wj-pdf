import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';

/** 50 pages of 800 by 600. */
const FIFTY = '/wj-test/fifty.pdf';
/** The space above a band, and below it. */
const SPACE = 16;

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  hosts.splice(0).forEach((host) => host.unmount());
});

/** Lets the browser send its events, and answers to them. */
async function settled(host: EngineHost): Promise<void> {
  await frames(3);
  host.sync();
  await frames(3);
  host.sync();
}

/** Opens a document in a window of 1000 by 700, one page at a time. */
async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: FIFTY, scroll: 'page', zoom: 1, ...inputs });
  host.mount();
  await host.until(() => expect(host.engine.status()).toBe('ready'));
  await settled(host);
  return host;
}

async function given(host: EngineHost, inputs: Partial<EngineInputs>): Promise<void> {
  host.give(inputs);
  host.sync();
  await settled(host);
}

/** The page of the reader, from 1. */
const pageOf = (host: EngineHost) => host.engine.readerPlace()?.page;

/** The pages that the reader can see, from 1. */
const seen = (host: EngineHost) =>
  host.engine
    .pages()
    .filter((page) => !page.isBeside)
    .map((page) => page.index + 1);

const endOf = ({ scroller }: EngineHost) => scroller.scrollHeight - scroller.clientHeight;

describe('Engine, one page at a time', () => {
  it('has only the page of the reader in the window, and the ones beside are hidden', async () => {
    const host = await opened({ page: 5 });
    expect(seen(host)).toEqual([5]);
    expect(pageOf(host)).toBe(5);
    expect(getComputedStyle(host.host(5)!).visibility).toBe('visible');
    for (const page of [4, 6]) {
      expect(getComputedStyle(host.host(page)!).visibility).toBe('hidden');
    }
    expect(host.scroller.scrollHeight).toBe(host.scroller.clientHeight);
    expect(host.scroller.scrollWidth).toBe(host.scroller.clientWidth);
  });

  it('puts a page that is lower than the window in the middle', async () => {
    const host = await opened({ zoom: 0.5 });
    const { top, bottom } = host.host(1)!.getBoundingClientRect();
    const window = host.scroller.getBoundingClientRect();
    expect(Math.abs(top - window.top - (window.bottom - bottom))).toBeLessThanOrEqual(2);
  });

  it('scrolls a tall page to its end, and the page stays the same', async () => {
    const host = await opened({ page: 2, zoom: 2 });
    host.scroller.scrollTo(0, endOf(host));
    await settled(host);
    expect(pageOf(host)).toBe(2);
    expect(host.scroller.scrollHeight).toBe(1200 + 2 * SPACE);
  });

  it('goes to a page, to the next and to the one before', async () => {
    const host = await opened({ zoom: 2 });
    host.engine.goTo(7);
    await settled(host);
    expect([pageOf(host), seen(host)]).toEqual([7, [7]]);
    expect(host.scroller.scrollTop).toBeLessThanOrEqual(SPACE);
    host.engine.goToNext();
    await settled(host);
    expect(seen(host)).toEqual([8]);
    host.engine.goToPrevious();
    await settled(host);
    expect(seen(host)).toEqual([7]);
  });

  it('shows two pages with a spread, and page 1 alone as a cover', async () => {
    const host = await opened({ spread: 'even', zoom: 0.5 });
    expect(seen(host)).toEqual([1]);
    host.engine.goToNext();
    await settled(host);
    expect(seen(host)).toEqual([2, 3]);
    await given(host, { spread: 'odd' });
    expect(seen(host)).toEqual([1, 2]);
  });

  it('has no scroll bar when the whole page is in the window', async () => {
    const host = await opened({ zoom: 'page-fit' });
    const { scroller } = host;
    expect(scroller.scrollHeight).toBe(scroller.clientHeight);
    expect(scroller.scrollWidth).toBe(scroller.clientWidth);
    host.resize(613, 431);
    await settled(host);
    expect(scroller.scrollHeight).toBe(scroller.clientHeight);
  });

  it('keeps the page when the pages follow each other again', async () => {
    const host = await opened({ page: 9 });
    await given(host, { scroll: 'vertical' });
    expect(pageOf(host)).toBe(9);
    expect(host.engine.pages().every((page) => !page.isBeside)).toBe(true);
    await given(host, { scroll: 'page' });
    expect(seen(host)).toEqual([9]);
  });

  it('begins each page at its left edge, when it is wider than the window', async () => {
    const host = await opened({ zoom: 2 });
    host.scroller.scrollTo(600, 0);
    await settled(host);
    host.engine.goToNext();
    await settled(host);
    expect(host.scroller.scrollLeft).toBeLessThanOrEqual(SPACE);
  });

  it('draws the page after before the reader turns to it', async () => {
    const host = await opened();
    await host.until(() => expect(host.host(2)?.querySelector('canvas')).toBeTruthy());
    expect(seen(host)).toEqual([1]);
  });

  it.each([
    ['another band', 6],
    // It is drawn already, but hidden.
    ['the band after', 2],
  ])('goes to a note in a page of %s, and gives it the focus', async (_, page) => {
    const host = await opened({ zoom: 2 });
    const id = host.engine.notes.add({ ...NEW.text, page })!;
    await settled(host);
    if (page === 2) {
      await host.until(() =>
        expect(host.host(2)?.querySelector('.wj-pdf-notes')?.childElementCount).toBeTruthy(),
      );
    }
    host.engine.notes.goTo(id, { focus: true });
    await settled(host);
    expect(seen(host)).toEqual([page]);
    await host.until(() =>
      expect(document.activeElement?.closest('.wj-pdf-page')).toBe(host.host(page)),
    );
  });
});

describe('Engine, what a turn tells', () => {
  it('has taken the key when the app around the pages hears of it', async () => {
    const host = new EngineHost();
    hosts.push(host);
    const taken: boolean[] = [];
    // As in a template, before the pages are there.
    host.viewer.addEventListener('keydown', (event) => taken.push(event.defaultPrevented));
    host.give({ src: FIFTY, scroll: 'page', zoom: 1 });
    host.mount();
    await host.until(() => expect(host.engine.status()).toBe('ready'));
    await settled(host);
    const key = { key: 'ArrowRight', bubbles: true, cancelable: true };
    host.scroller.dispatchEvent(new KeyboardEvent('keydown', key));
    expect(taken).toEqual([true]);
  });

  it('says which pages the reader sees, but not at the start', async () => {
    const host = await opened({ spread: 'even', zoom: 0.5 });
    expect(host.engine.turned()).toEqual({ first: 0, end: 0 });
    host.engine.goTo(4);
    await settled(host);
    expect(host.engine.turned()).toEqual({ first: 3, end: 5 });
    host.engine.goTo(5);
    await settled(host);
    expect(host.engine.turned()).toEqual({ first: 3, end: 5 });
  });

  it('says nothing for another document, nor when the pages follow each other', async () => {
    const host = await opened();
    host.engine.goToNext();
    await settled(host);
    expect(host.engine.turned()).toEqual({ first: 1, end: 2 });
    await given(host, { scroll: 'vertical' });
    expect(host.engine.turned()).toEqual({ first: 0, end: 0 });
    await given(host, { scroll: 'page' });
    host.engine.goToNext();
    await settled(host);
    await given(host, { src: '/wj-test/three.pdf' });
    await host.until(() => expect(host.engine.pageCount()).toBe(3));
    await settled(host);
    expect(host.engine.turned()).toEqual({ first: 0, end: 0 });
  });
});

describe('Engine, what a page takes with it at a turn', () => {
  async function openedText(): Promise<EngineHost> {
    const host = await opened({ src: '/wj-test/links.pdf' });
    await host.until(() => expect(host.host(1)!.querySelector('.wj-pdf-text span')).toBeTruthy());
    return host;
  }

  it('drops the selection of the page before', async () => {
    const host = await openedText();
    const text = host.host(1)!.querySelector('.wj-pdf-text span')!;
    document.getSelection()!.selectAllChildren(text);
    await settled(host);
    expect(document.getSelection()!.isCollapsed).toBe(false);
    host.engine.goToNext();
    await settled(host);
    expect(document.getSelection()!.isCollapsed).toBe(true);
  });

  it('drops the selection of a page that the reader sees no more in this scroll', async () => {
    const host = await opened({ page: 5, scroll: 'vertical', zoom: 0.5 });
    const text = document.createElement('p');
    text.textContent = 'Some text';
    host.host(6)!.append(text);
    document.getSelection()!.selectAllChildren(text);
    await settled(host);
    await given(host, { scroll: 'page' });
    expect(seen(host)).toEqual([5]);
    expect(document.getSelection()!.isCollapsed).toBe(true);
    expect(host.engine.turned()).toEqual({ first: 0, end: 0 });
  });

  it('keeps the selection of the whole document', async () => {
    const host = await openedText();
    host.engine.selectAll();
    await settled(host);
    host.engine.goToNext();
    await settled(host);
    expect(document.getSelection()!.isCollapsed).toBe(false);
  });

  it('gives the focus to the viewer, when a link of the page had it', async () => {
    const host = await openedText();
    await host.until(() => expect(host.host(1)!.querySelector('a')).toBeTruthy());
    host.host(1)!.querySelector('a')!.focus();
    await settled(host);
    host.engine.goToNext();
    await settled(host);
    await host.until(() => expect(document.activeElement).toBe(host.scroller));
  });
});
