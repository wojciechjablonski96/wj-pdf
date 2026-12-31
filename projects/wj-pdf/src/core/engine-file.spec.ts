import { addStyles, EngineHost } from '../../testing/engine-host';
import { attachedFiles, layeredPage } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';

/** A red square, a blue one beside it, and a green one that is not on the paper. */
const LAYERS = layeredPage([
  { name: 'Red', color: '1 0 0' },
  { name: 'Blue', color: '0 0 1' },
  { name: 'Green', color: '0 1 0', isPrinted: false },
]);
const [RED, BLUE] = ['5R', '6R'];

let host: EngineHost;
let paper: HTMLElement;
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

beforeEach(() => {
  host = new EngineHost();
  paper = document.body.appendChild(document.createElement('div'));
  Object.assign(paper.style, { width: '150px', height: '50px' });
});

afterEach(() => {
  host.unmount();
  paper.remove();
  vi.restoreAllMocks();
});

/** As an app does in `(loaded)`, before anything else sees the document. */
function whenLoaded(act: () => void): void {
  const push = host.events.push.bind(host.events);
  vi.spyOn(host.events, 'push').mockImplementation((...events) => {
    const length = push(...events);
    if (events.some(([name]) => name === 'loaded')) {
      act();
    }
    return length;
  });
}

const living = (result: Promise<boolean>) => {
  let isOver = false;
  void result.finally(() => (isOver = true));
  return host.until(() => expect(isOver).toBe(true));
};

/** What the first sheet has, when the window of the browser opens. */
function sheets(): string[] {
  const seen: string[] = [];
  vi.spyOn(window, 'print').mockImplementation(() => {
    seen.push(squares(document.querySelector<HTMLImageElement>('html > .wj-pdf-print img')));
  });
  return seen;
}

async function open(src: EngineInputs['src'], onReady: () => void = () => undefined) {
  host.give({ src });
  host.mount();
  await host.until(() => expect(host.told('loaded')).toHaveLength(1));
  onReady();
  return host.engine;
}

/** The squares that are in a picture of the page: the letters of their colours, or `-`. */
function squares(picture: HTMLCanvasElement | HTMLImageElement | null | undefined): string {
  const [width, height] = [300, 100];
  const context = new OffscreenCanvas(width, height).getContext('2d')!;
  if (!picture?.width) {
    return 'nothing';
  }
  context.drawImage(picture, 0, 0, width, height);
  return [50, 150, 250]
    .map((x) => {
      const [red, green, blue, alpha] = context.getImageData(x, 50, 1, 1).data;
      if (alpha === 0) {
        return ' ';
      }
      return ['r', 'g', 'b'].find(
        (_, i) => [red, green, blue][i] > 200 && red + green + blue < 400,
      );
    })
    .map((letter) => letter ?? '-')
    .join('');
}

const page = () => host.host(1)?.querySelector('canvas');
const inPage = (expected: string) => host.until(() => expect(squares(page())).toBe(expected));
const inPaper = (expected: string) =>
  host.until(() => expect(squares(paper.querySelector('canvas'))).toBe(expected));

describe('Engine, the layers of the file', () => {
  it('are hidden in the page and in its thumbnail, and come back', async () => {
    const engine = await open(LAYERS);
    engine.drawThumbnail(1, paper);
    await inPage('rbg');
    await inPaper('rbg');

    engine.layers.set(RED, false);
    await inPage('-bg');
    await inPaper('-bg');

    engine.layers.reset();
    await inPage('rbg');
    await inPaper('rbg');
  });

  it('are never seen when they are hidden as soon as the document is open', async () => {
    const seen = new Set<string>();
    const engine = await open(LAYERS, () => host.engine.layers.set(BLUE, false));

    await host.until(() => {
      seen.add(squares(page()));
      expect(squares(page())).toBe('r-g');
    });

    expect([...seen].filter((one) => one[1] === 'b')).toEqual([]);
    expect(engine.layers.entries()).toMatchObject([{}, { visible: false }, {}]);
  });

  it('are on the paper as the file says, or as they are on the screen', async () => {
    const onPaper = sheets();
    const engine = await open(LAYERS);

    await living(engine.print());
    expect(onPaper).toEqual(['rb-']);

    engine.layers.set(RED, false);
    const result = engine.print();
    // Too late for this one.
    engine.layers.set(BLUE, false);
    await living(result);
    expect(onPaper).toEqual(['rb-', '-bg']);
  });

  it('are on the paper as the app asked just before, as soon as the document is open', async () => {
    const onPaper = sheets();
    let result = Promise.resolve(false);
    whenLoaded(() => {
      host.engine.layers.set(RED, false);
      result = host.engine.print();
    });

    await open(LAYERS);
    await living(result);

    expect(onPaper).toEqual(['-bg']);
  });

  it('are forgotten with the document', async () => {
    const engine = await open(LAYERS);
    engine.layers.set(RED, false);
    await inPage('-bg');

    host.give({ src: LAYERS.slice() });
    await host.until(() => expect(host.told('loaded')).toHaveLength(2));

    await inPage('rbg');
  });
});

describe('Engine, the attachments', () => {
  it('are listed, read, and given to the reader', async () => {
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue();
    const engine = await open(attachedFiles([{ key: 'one', name: 'one.txt', text: 'hello' }]));
    await host.until(() => expect(engine.details.attachments()).toHaveLength(1));

    expect(new TextDecoder().decode((await engine.getAttachment('one'))!)).toBe('hello');
    expect(await engine.downloadAttachment('one')).toBe(true);
    expect(await engine.downloadAttachment('one', 'mine.txt')).toBe(true);
    expect(await engine.downloadAttachment('other')).toBe(false);

    const links = clicked.mock.contexts as HTMLAnchorElement[];
    expect(links.map(({ download }) => download)).toEqual(['one.txt', 'mine.txt']);
  });

  it('tell why one is not given', async () => {
    const warn = vi.fn();
    host = new EngineHost(undefined, warn);
    const engine = await open(attachedFiles([{ key: 'one', name: 'one.txt', text: 'hello' }]));
    await host.until(() => expect(engine.details.attachments()).toHaveLength(1));
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('no room');
    });

    await expect(engine.downloadAttachment('one')).rejects.toThrow();

    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('no room'));
  });

  it('are none without a document', async () => {
    expect(await host.engine.getAttachment('one')).toBeNull();
    expect(await host.engine.downloadAttachment('one')).toBe(false);
  });
});
