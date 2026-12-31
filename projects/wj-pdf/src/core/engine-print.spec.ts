import { EngineHost } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';

const LINKS = '/wj-test/links.pdf';

let host: EngineHost;
/** What is on the paper when the window opens. */
let onPaper: { readonly papers: string[]; readonly pictures: HTMLImageElement[] };

beforeEach(() => {
  host = new EngineHost();
  onPaper = { papers: [], pictures: [] };
  vi.spyOn(window, 'print').mockImplementation(() => {
    const sheets = [...document.querySelectorAll('html > .wj-pdf-print > div')];
    onPaper = {
      papers: sheets.map((sheet) => sheet.classList[1]),
      pictures: sheets.map((sheet) => sheet.querySelector('img')!),
    };
    window.dispatchEvent(new Event('beforeprint'));
    window.dispatchEvent(new Event('afterprint'));
  });
});

afterEach(() => {
  host.unmount();
  vi.restoreAllMocks();
});

async function open(inputs: Partial<EngineInputs> = {}): Promise<EngineHost['engine']> {
  host.give({ src: LINKS, ...inputs });
  host.mount();
  await host.until(() => expect(host.engine.status()).toBe('ready'));
  return host.engine;
}

/** The component lives while the print waits: it comes after the pages of the screen. */
async function living<T>(result: Promise<T>): Promise<T> {
  let isOver = false;
  const end = () => (isOver = true);
  result.then(end, end);
  await host.until(() => expect(isOver).toBe(true));
  return result;
}

const paper = () => document.querySelector('.wj-pdf-print');

/** The bytes of a picture, to tell whether two are the same. */
async function bytesOf({ src }: HTMLImageElement): Promise<string> {
  const response = await fetch(src);
  return new Uint8Array(await response.arrayBuffer()).join();
}

describe('Engine, the print', () => {
  it('puts the pages on the paper, and tells it', async () => {
    const engine = await open();
    expect(engine.printing()).toBeNull();
    const result = engine.print();
    expect(engine.printing()).toEqual({ done: 0, total: engine.pageCount() });
    expect(await living(result)).toBe(true);
    expect(onPaper.pictures).toHaveLength(engine.pageCount());
    expect(host.told('printed')).toEqual([{ pages: engine.pagesToPrint() }]);
  });

  it('follows what the app chose, and first what it is asked for', async () => {
    const engine = await open({ printOptions: () => [{ pages: [2, 1] }, { resolution: 72 }] });
    expect(engine.pagesToPrint()).toEqual([2, 1]);
    expect(engine.pagesToPrint({ pages: [1] })).toEqual([1]);
    await living(engine.print({ pages: [1] }));
    const [{ naturalWidth }] = onPaper.pictures;
    await living(engine.print({ pages: [1], resolution: 144 }));
    expect(onPaper.pictures[0].naturalWidth).toBe(naturalWidth * 2);
  });

  it('has the notes of the layers that are shown, unless the app does not want them', async () => {
    const engine = await open();
    const print = async (notes?: boolean) => {
      await living(engine.print({ pages: [1], notes }));
      return bytesOf(onPaper.pictures[0]);
    };
    const without = await print();
    engine.notes.add({ ...NEW.drawing, page: 1 });
    expect(await print()).not.toBe(without);
    expect(await print(false)).toBe(without);
    engine.notes.changeLayer(engine.notes.layers()[0].id, { visible: false });
    expect(await print()).toBe(without);
  });

  it('is stopped by the app and by the end of the document', async () => {
    const engine = await open();
    const stopped = engine.print();
    engine.cancelPrint();
    expect(await stopped).toBe(false);
    const closed = engine.print();
    host.give({ src: null });
    expect(await closed).toBe(false);
    expect(window.print).not.toHaveBeenCalled();
  });

  it('leaves nothing in the app when the document is closed after the window', async () => {
    const engine = await open();
    await living(engine.print({ pages: [1] }));
    expect(paper()).not.toBeNull();
    host.give({ src: null });
    expect(paper()).toBeNull();
  });

  it('prints nothing without a document', async () => {
    const { engine } = host;
    expect(engine.pagesToPrint()).toEqual([]);
    expect(await engine.print()).toBe(false);
    host.mount();
    expect(await engine.print({ pages: [1] })).toBe(false);
  });

  it('says which page could not be printed', async () => {
    const engine = await open();
    const cause = new Error('It broke');
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(() => {
      throw cause;
    });
    await expect(living(engine.print({ pages: [2] }))).rejects.toMatchObject({ kind: 'unknown' });
    expect(host.told('pageFailed')).toEqual([{ page: 2, cause }]);
    expect(host.told('printed')).toEqual([]);
  });
});

describe('Engine, the focus', () => {
  it('tells whether it is in the viewer', async () => {
    const engine = await open();
    host.scroller.focus();
    expect(engine.focused()).toBe(true);
    host.scroller.blur();
    expect(engine.focused()).toBe(false);
  });
});
