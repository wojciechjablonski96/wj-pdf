import { addStyles, EngineHost } from '../../testing/engine-host';

/** 50 pages of 800 by 600 without text. */
const FIFTY = '/wj-test/fifty.pdf';
/** Three pages, with the text "Page 1" and so on. */
const SMALL = '/wj-test/small.pdf';
/** 500 pages of text. */
const MIXED = '/wj-test/mixed.pdf';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  document.getSelection()!.removeAllRanges();
  hosts.splice(0).forEach((host) => host.unmount());
  vi.restoreAllMocks();
});

function mounted(src: string, warn?: (message: string) => void): EngineHost {
  const host = new EngineHost('/wj-test/pdfjs/', warn);
  hosts.push(host);
  host.give({ src });
  host.mount();
  return host;
}

const pagesOf = (host: EngineHost) => host.engine.pages().map(({ index }) => index + 1);
const layerOf = (host: EngineHost, page: number) =>
  host.host(page)?.querySelector<HTMLElement>('.wj-pdf-text');
const canvasOf = (host: EngineHost, page: number) => host.host(page)?.querySelector('canvas');

/** Until the first letters of a page can be selected. */
async function letterOf(host: EngineHost, page: number): Promise<Node> {
  await host.until(() => expect(layerOf(host, page)?.querySelector('span')).toBeTruthy());
  return layerOf(host, page)!.querySelector('span')!.firstChild!;
}

async function goTo(host: EngineHost, page: number): Promise<void> {
  host.engine.goTo(page);
  await host.until(() => expect(host.host(page)).toBeDefined());
}

/** A click on the text of a page, then another with Shift far away. */
async function selectPages(host: EngineHost, from: number, to: number): Promise<void> {
  const selection = document.getSelection()!;
  await goTo(host, from);
  selection.collapse(await letterOf(host, from), 1);
  await host.until(() => expect(pagesOf(host)).toContain(from));
  // The browser tells of a selection later.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await goTo(host, to);
  selection.extend(await letterOf(host, to), 2);
}

const range = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, position) => first + position);

describe('Engine, selection', () => {
  it('keeps the selected pages, with a hole, and the same elements', async () => {
    const host = mounted(MIXED);
    await selectPages(host, 2, 6);
    await host.until(() => expect(pagesOf(host)).toEqual(expect.arrayContaining(range(2, 6))));
    const elements = range(2, 6).map((page) => host.host(page));
    await goTo(host, 100);
    await host.until(() => expect(pagesOf(host).at(0)).toBe(2));
    expect(pagesOf(host).slice(0, 5)).toEqual(range(2, 6));
    expect(pagesOf(host).slice(5)).toEqual(expect.arrayContaining([99, 100]));
    expect(range(2, 6).map((page) => host.host(page))).toEqual(elements);
    document.getSelection()!.removeAllRanges();
    await host.until(() => expect(pagesOf(host)[0]).toBe(99));
  });

  it('frees the drawing of a page that is only kept, and draws it again', async () => {
    const host = mounted(MIXED);
    await selectPages(host, 2, 2);
    await host.until(() => expect(canvasOf(host, 2)).toBeTruthy());
    const layer = layerOf(host, 2);
    await goTo(host, 100);
    await host.until(() => expect(canvasOf(host, 2)).toBeNull());
    expect(layerOf(host, 2)).toBe(layer);
    await goTo(host, 2);
    await host.until(() => expect(canvasOf(host, 2)).toBeTruthy());
    expect(layerOf(host, 2)).toBe(layer);
  });

  it('keeps 50 pages from the start, also when the far end has left', async () => {
    const host = mounted(MIXED);
    await selectPages(host, 80, 2);
    await host.until(() => expect(pagesOf(host)).toEqual(expect.arrayContaining(range(31, 80))));
    await goTo(host, 200);
    await host.until(() => expect(pagesOf(host).slice(0, 50)).toEqual(range(31, 80)));
    await new Promise((resolve) => setTimeout(resolve, 50));
    host.sync();
    expect(pagesOf(host).slice(0, 50)).toEqual(range(31, 80));
  });

  it('makes no new layout for a selection inside one page', async () => {
    const host = mounted(MIXED);
    await selectPages(host, 1, 1);
    await host.until(() => expect(layerOf(host, 2)?.childElementCount).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const pages = host.engine.pages();
    document.getSelection()!.extend(await letterOf(host, 1), 4);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.engine.pages()).toBe(pages);
  });

  it('keeps the pages of a viewer that is hidden, without drawings', async () => {
    const host = mounted(SMALL);
    await selectPages(host, 1, 1);
    await host.until(() => expect(canvasOf(host, 1)).toBeTruthy());
    const letter = await letterOf(host, 1);
    host.resize(1000, 0);
    await host.until(() => expect(pagesOf(host)).toEqual([1]));
    await host.until(() => expect(canvasOf(host, 1)).toBeNull());
    expect(host.scroller.contains(letter)).toBe(true);
  });

  it('forgets it with its document', async () => {
    const host = mounted(MIXED);
    await selectPages(host, 100, 102);
    await host.until(() => expect(pagesOf(host)).toContain(101));
    host.give({ src: SMALL });
    expect(document.getSelection()!.rangeCount).toBe(0);
    await host.until(() => expect(layerOf(host, 1)?.textContent).toBe('Page 1'));
    expect(pagesOf(host).every((page) => page <= 3)).toBe(true);
  });

  it('forgets it when the viewer goes away', async () => {
    const host = mounted(SMALL);
    await selectPages(host, 1, 2);
    hosts.splice(0);
    host.unmount();
    expect(document.getSelection()!.rangeCount).toBe(0);
    expect(host.engine.pages()).toEqual([]);
  });

  it('leaves the selection of another viewer, and its pages', async () => {
    const [one, other] = [mounted(SMALL), mounted(MIXED)];
    await selectPages(other, 2, 2);
    const text = document.getSelection()!.toString();
    expect(text).toHaveLength(1);
    await goTo(other, 100);
    await other.until(() => expect(pagesOf(other).slice(0, 2)).toEqual([2, 99]));
    one.give({ src: FIFTY });
    await one.until(() => expect(one.engine.pageCount()).toBe(50));
    expect(document.getSelection()!.toString()).toBe(text);
    await goTo(one, 40);
    await one.until(() => expect(pagesOf(one)[0]).toBe(39));
    other.sync();
    expect(pagesOf(other).slice(0, 2)).toEqual([2, 99]);
  });

  /** What the reader does with Ctrl+C. */
  function copy(target: Element): DataTransfer {
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData });
    target.dispatchEvent(event);
    return clipboardData;
  }

  it('copies the text of the whole document, and keeps none of its pages', async () => {
    const write = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue();
    const warn = vi.fn();
    const host = mounted(MIXED, warn);
    host.engine.selectAll();
    expect(document.getSelection()!.isCollapsed).toBe(true);
    await letterOf(host, 1);
    host.engine.selectAll();
    await goTo(host, 100);
    await letterOf(host, 100);
    expect(pagesOf(host)).not.toContain(1);
    copy(host.scroller);
    expect(host.engine.copy()).toEqual({ isRunning: true, missing: 0 });
    const [[[item]]] = write.mock.calls;
    const text = await (await item.getType('text/plain')).text();
    const { pageCount, search } = host.engine;
    expect(pageCount()).toBe(500);
    expect(search.status()).toBe('idle');
    const last = await letterOf(host, 100);
    expect(text).toContain(last.textContent);
    expect(text.split('\n').length).toBeGreaterThanOrEqual(500);
    await host.until(() => expect(host.engine.copy()?.isRunning).toBe(false));
    expect(host.engine.copy()).toEqual({ isRunning: false, missing: 0 });
    expect(warn).not.toHaveBeenCalled();
    host.give({ src: SMALL });
    expect(host.engine.copy()).toBeNull();
    expect(document.getSelection()!.rangeCount).toBe(0);
  });

  it('warns of the pages that are missing from a copy', async () => {
    const warn = vi.fn();
    const host = mounted(SMALL, warn);
    await selectPages(host, 1, 3);
    await host.until(() => expect(layerOf(host, 2)?.textContent).toBe('Page 2'));
    layerOf(host, 2)!.remove();
    const clipboardData = copy(layerOf(host, 3)!);
    expect(clipboardData.getData('text/plain')).toBe('age 1\nPa');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'The copied text is without 1 of the selected pages: their text is not ready, or cannot be read.',
    );
  });
});
