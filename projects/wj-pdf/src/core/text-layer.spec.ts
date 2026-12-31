import { TextLayer, type PDFPageProxy } from 'pdfjs-dist';

import { addStyles } from '../../testing/engine-host';
import { Loader } from './loader';
import { showText, type TextOptions } from './text-layer';

const PAUSE = 80;

/** What an element takes from the ones around it, and would move or show the letters. */
const INHERITED = [
  '-webkit-text-fill-color',
  '-webkit-text-stroke-width',
  'font-size',
  'font-size-adjust',
  'font-stretch',
  'font-style',
  'font-variant',
  'font-weight',
  'letter-spacing',
  'line-height',
  'text-align',
  'text-indent',
  'text-shadow',
  'text-transform',
  'word-spacing',
];

let host: HTMLElement;
let page: PDFPageProxy;
let close: () => void;
let removeStyles: () => void;
const failed = vi.fn<(cause: unknown) => void>();

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

beforeEach(async () => {
  host = document.body.appendChild(document.createElement('div'));
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  close = loader.load('/wj-test/small.pdf');
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status === 'ready') {
    page = await state.document.getPage(2);
  }
});

afterEach(() => {
  close();
  host.remove();
  failed.mockReset();
  vi.restoreAllMocks();
});

const show = (options: Partial<TextOptions> = {}) =>
  showText(page, host, { TextLayer, failed, ...options }).cancel;
/** Its promise tells that the text is there, or that it will not come. */
const reading = (options: Partial<TextOptions> = {}) =>
  showText(page, host, { TextLayer, failed, ...options });
const layer = () => host.querySelector<HTMLElement>('.wj-pdf-text');
const until = (check: () => void) => vi.waitFor(check, 20_000);
const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE));

/** The canvas that pdf.js measures the letters with. */
const measuring = () => document.querySelectorAll('body > canvas').length;

/** The text of the page arrives when the test wants, after a first word. */
function heldText() {
  let stream!: ReadableStreamDefaultController;
  const cancelled = vi.fn();
  const source = new ReadableStream({
    start: (controller) => {
      stream = controller;
      controller.enqueue({
        items: [
          {
            str: 'first',
            dir: 'ltr',
            transform: [12, 0, 0, 12, 40, 40],
            width: 30,
            height: 12,
            fontName: 'a',
            hasEOL: false,
          },
        ],
        styles: { a: { fontFamily: 'serif', ascent: 1, descent: 0, vertical: false } },
        lang: null,
      });
    },
    cancel: cancelled,
  });
  vi.spyOn(page, 'streamTextContent').mockReturnValue(source);
  return { stream, cancelled };
}

describe('showText', () => {
  it('puts the text of the page after what is in the host', async () => {
    const canvas = host.appendChild(document.createElement('canvas'));
    const remove = show();
    await until(() => expect(layer()?.textContent).toBe('Page 2'));
    expect(host.firstElementChild).toBe(canvas);
    expect(host.lastElementChild).toBe(layer());
    remove();
    expect([...host.children]).toEqual([canvas]);
    expect(failed).not.toHaveBeenCalled();
  });

  it('has the size of the page at the zoom of the content', async () => {
    host.style.setProperty('--wj-pdf-zoom', '0.5');
    show();
    await until(() => expect(layer()).not.toBeNull());
    const { width, height } = getComputedStyle(layer()!);
    // 842 by 595 points, at half of 96 pixels an inch.
    expect(Number.parseFloat(width)).toBeCloseTo(561.3, 0);
    expect(Number.parseFloat(height)).toBeCloseTo(396.7, 0);
  });

  it('counts the unit of the page', async () => {
    vi.spyOn(page, 'userUnit', 'get').mockReturnValue(2);
    host.style.setProperty('--wj-pdf-zoom', '0.5');
    show();
    await until(() => expect(layer()).not.toBeNull());
    expect(Number.parseFloat(getComputedStyle(layer()!).width)).toBeCloseTo(1122.7, 0);
  });

  it('leaves nothing when it is removed while the text arrives', async () => {
    const { cancelled } = heldText();
    const before = measuring();
    const remove = show();
    await until(() => expect(measuring()).toBe(before + 1));
    remove();
    await until(() => expect(cancelled).toHaveBeenCalled());
    close();
    await until(() => expect(measuring()).toBe(before));
    expect(host.childElementCount).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  });

  it('ends when the text is there, when it fails and when it is removed', async () => {
    await reading().promise;
    expect(layer()?.textContent).toBe('Page 2');
    heldText().stream.error(new Error('broken'));
    await reading().promise;
    expect(failed).toHaveBeenCalledOnce();
    heldText();
    const { promise, cancel } = reading();
    cancel();
    await promise;
    expect(failed).toHaveBeenCalledOnce();
  });

  it('shows no part of a text that breaks', async () => {
    const { stream } = heldText();
    const cause = new Error('broken');
    show();
    await pause();
    expect(host.childElementCount).toBe(0);
    stream.error(cause);
    await until(() => expect(failed).toHaveBeenCalledExactlyOnceWith(cause));
    expect(host.childElementCount).toBe(0);
  });

  it('tells also when pdf.js refuses at once, after it has returned', async () => {
    const cause = new Error('refused');
    vi.spyOn(page, 'streamTextContent').mockImplementation(() => {
      throw cause;
    });
    show();
    expect(failed).not.toHaveBeenCalled();
    await until(() => expect(failed).toHaveBeenCalledExactlyOnceWith(cause));
  });

  it('gives up on a text that never ends', async () => {
    const { cancelled } = heldText();
    show({ timeLimit: 30 });
    await until(() => expect(failed).toHaveBeenCalledOnce());
    expect(String(failed.mock.calls[0][0])).toContain('0.03 seconds');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(host.childElementCount).toBe(0);
  });

  it('gives up also when pdf.js never answers', async () => {
    class SilentTextLayer extends TextLayer {
      override render() {
        return new Promise<never>(() => undefined);
      }
    }
    show({ TextLayer: SilentTextLayer, timeLimit: 30 });
    await until(() => expect(failed).toHaveBeenCalledOnce());
    expect(String(failed.mock.calls[0][0])).toContain('0.03 seconds');
    expect(host.childElementCount).toBe(0);
  });

  it('counts no more when the text is there', async () => {
    const abort = vi.spyOn(AbortController.prototype, 'abort');
    const removed = vi.spyOn(document, 'removeEventListener');
    heldText().stream.close();
    show({ timeLimit: 500 });
    await until(() => expect(layer()?.textContent).toBe('first'));
    await until(() =>
      expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function)),
    );
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(abort).not.toHaveBeenCalled();
  });

  it('counts no more when it is removed', () => {
    const removed = vi.spyOn(document, 'removeEventListener');
    heldText();
    const remove = show();
    expect(removed).not.toHaveBeenCalled();
    remove();
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('gives its pieces and their marks, and says its language', async () => {
    const { stream } = heldText();
    const shown = vi.fn<NonNullable<TextOptions['shown']>>(() => () => undefined);
    show({ shown });
    const word = { dir: 'ltr', transform: [12, 0, 0, 12, 40, 80], fontName: 'a', hasEOL: false };
    stream.enqueue({
      items: [
        { type: 'beginMarkedContentProps', id: 'a', tag: 'P' },
        { ...word, str: '', width: 0, height: 0 },
        { ...word, str: 'second', width: 40, height: 12 },
        { type: 'endMarkedContent' },
      ],
      styles: {},
      lang: 'it-it',
    });
    stream.close();
    await until(() => expect(shown).toHaveBeenCalledOnce());
    const [{ container, pieces, marks }] = shown.mock.calls[0];
    expect(container).toBe(layer());
    expect(container.lang).toBe('it-IT');
    expect(container.querySelector('.markedContent')).toBeNull();
    expect(pieces.map(({ textContent }) => textContent)).toEqual(['first', '', 'second']);
    expect(marks.owners(() => true)).toEqual([null, 'a', 'a']);
  });

  it('does not take the letters of the app', async () => {
    const styles = async (style: string) => {
      host.style.cssText = style;
      const remove = show();
      await until(() => expect(layer()).not.toBeNull());
      const { width } = layer()!.querySelector('span')!.getBoundingClientRect();
      const computed = getComputedStyle(layer()!.querySelector('span')!);
      const found = INHERITED.map((name) => [name, computed.getPropertyValue(name)]);
      remove();
      return { width, found };
    };
    const zoom = '--wj-pdf-zoom: 1;';
    const hostile = `${zoom} font: italic small-caps 900 condensed 40px / 3 serif;
      letter-spacing: 9px; word-spacing: 9px; text-indent: 40px; text-align: right;
      text-transform: uppercase; text-shadow: 0 0 2px red; font-size-adjust: 1;
      -webkit-text-stroke: 2px red; -webkit-text-fill-color: red`;
    const alone = await styles(zoom);
    expect(await styles(hostile)).toEqual(alone);
    expect(alone.found).toContainEqual(['-webkit-text-fill-color', 'rgba(0, 0, 0, 0)']);
  });
});
