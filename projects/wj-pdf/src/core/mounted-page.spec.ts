import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { addStyles } from '../../testing/engine-host';
import { AS_IN_FILE, type LayersLook } from './file-layers';
import { Loader } from './loader';
import { mountPage, type MountOptions } from './mounted-page';
import { RenderQueue } from './render-queue';
import { signal } from './signals';
import type { Watch } from './watch';

let pdf: PDFDocumentProxy;
let close: () => void;
let host: HTMLElement;
let isOpen: boolean;
const scale = signal(1);
const isNear = signal(true);
const textLinks = signal(false);
const layers = signal<LayersLook | null>(AS_IN_FILE);
const failed = vi.fn<(cause: unknown) => void>();
const textFailed = vi.fn<(cause: unknown) => void>();
const follow = vi.fn();
const linksWarn = vi.fn<(problem: string) => void>();
const structureWarn = vi.fn<(problem: string) => void>();
const linksRemoved = vi.fn();
const focusLost = vi.fn();
const notShown = vi.fn<(isNotShown: boolean) => void>();
const sized = vi.fn();
const unmounts: (() => void)[] = [];

/** One for the page that is near or not, and one more when the page has arrived. */
const watches = new Set<() => void>();
const watch: Watch = (read, act) => {
  const tell = () => act(read());
  watches.add(tell);
  queueMicrotask(() => watches.has(tell) && tell());
  return () => watches.delete(tell);
};
/** Tells of the scale, and of a page that is near or not, by hand. */
const tellChange = () => watches.forEach((tell) => tell());
const arrived = () => vi.waitFor(() => expect(watches.size).toBe(2));

beforeAll(async () => {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  close = loader.load('/wj-test/small.pdf');
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status === 'ready') {
    pdf = state.document;
  }
});

afterAll(() => close());

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  isOpen = true;
  scale.set(1);
  isNear.set(true);
  textLinks.set(false);
  layers.set(AS_IN_FILE);
});

afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount());
  host.remove();
  failed.mockReset();
  textFailed.mockReset();
  follow.mockReset();
  linksWarn.mockReset();
  structureWarn.mockReset();
  linksRemoved.mockReset();
  focusLost.mockReset();
  notShown.mockReset();
  sized.mockReset();
  vi.restoreAllMocks();
});

function mount(options: Partial<MountOptions> = {}, index = 0): () => void {
  const unmount = mountPage(pdf, index, host, {
    queue: new RenderQueue(() => 0),
    scale,
    layers,
    isNear,
    watch,
    isOpen: () => isOpen,
    sized,
    failed,
    TextLayer,
    textFailed,
    follow,
    linksWarn,
    structureWarn,
    linksRemoved,
    focusLost,
    textLinks,
    linkToPage: String,
    notShown,
    ...options,
  });
  unmounts.push(unmount);
  return unmount;
}

const canvas = () => host.querySelector('canvas');
const sheet = () => host.querySelector<HTMLElement>('.wj-pdf-sheet')!;
const text = () => host.querySelector('.wj-pdf-text')?.textContent;
const drawn = (width: number) =>
  vi.waitFor(() => expect(canvas()?.width).toBe(width), { timeout: 20_000 });
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** `getPage` answers when the test wants. */
function heldPage() {
  const answer = deferred<PDFPageProxy>();
  vi.spyOn(pdf, 'getPage').mockReturnValue(answer.promise);
  return answer;
}

it('mountPage draws the page, and tells its size', async () => {
  const unmount = mount({}, 1);
  await drawn(1122);
  const size = {
    width: expect.closeTo((842 * 96) / 72, 2),
    height: expect.closeTo((595 * 96) / 72, 2),
  };
  expect(sized).toHaveBeenCalledExactlyOnceWith(size, await pdf.getPage(2));
  unmount();
  expect(host.childElementCount).toBe(0);
  expect(watches.size).toBe(0);
  expect(failed).not.toHaveBeenCalled();
});

it('mountPage lets the queue rest only after the first drawing', async () => {
  const queue = new RenderQueue(() => 0);
  // A framework tells of the changes later.
  let tellFirst: () => void = () => undefined;
  const lateWatch: Watch = (read, act) => {
    tellFirst = () => act(read());
    return () => undefined;
  };
  mount({ queue, watch: lateWatch });
  const rested = vi.fn();
  void queue.rest(60_000).then(rested);
  await vi.waitFor(() => expect(sized).toHaveBeenCalled(), 10_000);
  await pause(20);
  expect(rested).not.toHaveBeenCalled();
  expect(canvas()).toBeNull();
  tellFirst();
  await vi.waitFor(() => expect(rested).toHaveBeenCalled(), 20_000);
  expect(canvas()?.width).toBe(793);
});

it('mountPage puts everything in one sheet, which knows the sides that the file gives', async () => {
  const page = await pdf.getPage(2);
  const dest = [2, { name: 'Fit' }];
  vi.spyOn(page, 'getAnnotations').mockResolvedValue([
    { subtype: 'Link', dest, rect: [0, 0, 100, 100] },
  ]);
  const unmount = mount({}, 1);
  await vi.waitFor(() => expect(sheet()?.childElementCount).toBe(3), 20_000);
  expect([...host.children]).toEqual([sheet()]);
  expect([...sheet().children].map(({ className }) => className).sort()).toEqual([
    '',
    'wj-pdf-links',
    'wj-pdf-text',
  ]);
  expect(canvas()?.parentElement).toBe(sheet());
  const side = (name: string) => Number(sheet().style.getPropertyValue(`--wj-pdf-sheet-${name}`));
  expect(side('width')).toBeCloseTo((842 * 96) / 72, 2);
  expect(side('height')).toBeCloseTo((595 * 96) / 72, 2);
  unmount();
  expect(host.childElementCount).toBe(0);
});

it('mountPage draws when the scale is known, and again when it changes', async () => {
  scale.set(0);
  mount();
  await arrived();
  await pause(50);
  expect(canvas()).toBeNull();
  scale.set(1);
  tellChange();
  await drawn(793);
  scale.set(2);
  tellChange();
  await drawn(1586);
});

describe('mountPage, text', () => {
  /** Whether each reading of the text began with a drawing in view. */
  function spyOnText(page: PDFPageProxy) {
    const read = page.streamTextContent.bind(page);
    const drawings: (number | undefined)[] = [];
    vi.spyOn(page, 'streamTextContent').mockImplementation(() => {
      drawings.push(canvas()?.width);
      return read();
    });
    return drawings;
  }

  it('comes after the first drawing, once for all the zooms', async () => {
    const drawings = spyOnText(await pdf.getPage(1));
    const unmount = mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    const layer = host.querySelector('.wj-pdf-text');
    scale.set(2);
    tellChange();
    await drawn(1586);
    await pause(50);
    expect(drawings).toEqual([793]);
    expect([...sheet().children]).toEqual([canvas(), layer]);
    unmount();
    expect(host.childElementCount).toBe(0);
    expect(textFailed).not.toHaveBeenCalled();
  });

  it('comes with the next drawing when a zoom cancels the first', async () => {
    const page = await pdf.getPage(1);
    const drawings = spyOnText(page);
    const render = vi.spyOn(page, 'render');
    // The first drawing is cancelled as soon as it has started.
    render.mockImplementationOnce((parameters) => {
      render.mockRestore();
      const task = page.render(parameters);
      queueMicrotask(() => {
        scale.set(2);
        tellChange();
      });
      return task;
    });
    mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    expect(drawings).toEqual([1586]);
  });

  it('comes also when the page cannot be drawn', async () => {
    const page = await pdf.getPage(1);
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    expect(failed).toHaveBeenCalledOnce();
  });

  it('does not come when the app removes the page that cannot be drawn', async () => {
    const page = await pdf.getPage(1);
    const drawings = spyOnText(page);
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    const unmount = mount();
    failed.mockImplementation(() => unmount());
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce(), 20_000);
    await pause(20);
    expect(drawings).toEqual([]);
  });

  it('tells apart a text that cannot be read, and keeps the drawing', async () => {
    const cause = new Error('no text');
    const page = await pdf.getPage(1);
    vi.spyOn(page, 'streamTextContent').mockImplementation(() => {
      throw cause;
    });
    mount();
    await vi.waitFor(() => expect(textFailed).toHaveBeenCalledExactlyOnceWith(cause), 20_000);
    expect(canvas()?.width).toBe(793);
    expect(failed).not.toHaveBeenCalled();
  });

  it('is not a failure when the document is closed', async () => {
    const page = await pdf.getPage(1);
    const read = vi.spyOn(page, 'streamTextContent').mockImplementation(() => {
      isOpen = false;
      throw new Error('closed');
    });
    mount();
    await vi.waitFor(() => expect(read).toHaveBeenCalled(), 20_000);
    await pause(20);
    expect(textFailed).not.toHaveBeenCalled();
  });
});

describe('mountPage, links', () => {
  const links = () => host.querySelector('.wj-pdf-links');
  const shown = () => vi.waitFor(() => expect(links()).not.toBeNull(), 20_000);
  const move = (near: boolean) => {
    isNear.set(near);
    tellChange();
  };
  /** The page says that it has one link, to page 3. Whether each reading began with a drawing. */
  async function spyOnLinks() {
    const page = await pdf.getPage(1);
    const drawings: (number | undefined)[] = [];
    const dest = [2, { name: 'Fit' }];
    const read = vi.spyOn(page, 'getAnnotations').mockImplementation(async () => {
      drawings.push(canvas()?.width);
      return [{ subtype: 'Link', dest, rect: [0, 0, 100, 100] }];
    });
    return { page, drawings, read };
  }

  it('come after the first drawing, once for all the zooms, and go with the page', async () => {
    const { drawings } = await spyOnLinks();
    const unmount = mount();
    await shown();
    const layer = links();
    scale.set(2);
    tellChange();
    await drawn(1586);
    await pause(50);
    expect(drawings).toEqual([793]);
    expect(links()).toBe(layer);
    layer?.querySelector('a')?.click();
    expect(follow).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ index: 2 }));
    unmount();
    expect(host.childElementCount).toBe(0);
    expect(linksRemoved).not.toHaveBeenCalled();
  });

  it('come also when the page cannot be drawn', async () => {
    const { page } = await spyOnLinks();
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    mount();
    await shown();
    expect(failed).toHaveBeenCalledOnce();
  });

  it('are not there while a page is only kept, and are again when it is near', async () => {
    const { drawings } = await spyOnLinks();
    isNear.set(false);
    mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    await pause(50);
    expect(drawings).toEqual([]);
    move(true);
    await shown();
    move(false);
    expect(links()).toBeNull();
    expect(linksRemoved).toHaveBeenCalledOnce();
    expect(text()).toBe('Page 1');
    move(true);
    await shown();
    expect(drawings).toEqual([793, 793]);
    expect(host.querySelectorAll('.wj-pdf-links')).toHaveLength(1);
  });

  it('are also those written in the text, when it is wanted and the page is near', async () => {
    onTestFinished(await addStyles());
    const { page } = await spyOnLinks();
    const read = page.streamTextContent.bind(page);
    vi.spyOn(page, 'streamTextContent').mockImplementation((options) => {
      const items = new TransformStream({
        transform: (part: { items: object[] }, to) =>
          to.enqueue({
            ...part,
            items: part.items.map((item) => ({ ...item, str: 'www.a.test' })),
          }),
      });
      return read(options).pipeThrough(items);
    });
    const written = () => host.querySelector<HTMLElement>('[aria-label="www.a.test"]');
    const want = (isWanted: boolean) => {
      textLinks.set(isWanted);
      tellChange();
    };
    mount();
    await shown();
    await vi.waitFor(() => expect(text()).toContain('www.a.test'), 20_000);
    await pause(50);
    expect(written()).toBeNull();
    want(true);
    expect(written()).not.toBeNull();
    move(false);
    expect(written()).toBeNull();
    move(true);
    await vi.waitFor(() => expect(written()).not.toBeNull());
    expect(links()?.childElementCount).toBe(2);
    want(false);
    expect(links()?.childElementCount).toBe(1);
    expect(focusLost).not.toHaveBeenCalled();
    want(true);
    written()?.focus();
    want(false);
    expect(focusLost).toHaveBeenCalledOnce();
  });

  it('are not a failure of the page when they cannot be read', async () => {
    const { read } = await spyOnLinks();
    read.mockRejectedValue(new Error('no links'));
    mount();
    await vi.waitFor(() => expect(linksWarn).toHaveBeenCalledOnce(), 20_000);
    expect(linksWarn.mock.calls[0][0]).toContain('no links');
    expect(failed).not.toHaveBeenCalled();
    expect(canvas()?.width).toBe(793);
  });

  it('are not read for a page that was unmounted, and nothing is said of a closed one', async () => {
    const { read, drawings } = await spyOnLinks();
    mount()();
    await pause(100);
    expect(drawings).toEqual([]);
    read.mockImplementation(async () => {
      isOpen = false;
      throw new Error('closed');
    });
    mount();
    await vi.waitFor(() => expect(isOpen).toBe(false), 20_000);
    await pause(20);
    expect(linksWarn).not.toHaveBeenCalled();
  });
});

describe('mountPage, the structure of the page', () => {
  /** The page says that its text is a heading, with a link in it. */
  async function giveStructure() {
    const page = await pdf.getPage(1);
    const read = page.streamTextContent.bind(page);
    vi.spyOn(page, 'streamTextContent').mockImplementation((options) => {
      const items = [{ type: 'beginMarkedContentProps', id: 'a', tag: 'H1' }];
      const marked = new TransformStream({
        start: (controller) => controller.enqueue({ items, styles: {}, lang: 'en' }),
      });
      return read(options).pipeThrough(marked);
    });
    vi.spyOn(page, 'getAnnotations').mockResolvedValue([
      { id: '7R', subtype: 'Link', url: 'https://links.test/', rect: [0, 0, 60, 84] },
    ]);
    const link = {
      role: 'Link',
      children: [
        { type: 'content', id: 'a' },
        { type: 'annotation', id: 'pdfjs_internal_id_7R' },
      ],
    };
    return vi
      .spyOn(page, 'getStructTree')
      .mockResolvedValue({ role: 'Root', children: [{ role: 'H1', children: [link] }] });
  }
  const heading = () => host.querySelector('.wj-pdf-structure > [role=heading]');
  /** The place of the link in the heading. */
  const place = () => heading()?.querySelector('[role=heading] > span > span');

  it('comes with the text and the links, which leave while the page is only kept', async () => {
    const asked = await giveStructure();
    const unmount = mount();
    await vi.waitFor(() => expect(heading()).not.toBeNull(), 20_000);
    expect(canvas()?.width).toBeGreaterThan(0);
    expect(place()?.getAttribute('aria-owns')).toBe(host.querySelector('a')?.id);
    isNear.set(false);
    tellChange();
    await vi.waitFor(() => expect(host.querySelector('a')).toBeNull());
    expect(heading()).not.toBeNull();
    expect(place()?.hasAttribute('aria-owns')).toBe(false);
    isNear.set(true);
    tellChange();
    await vi.waitFor(() => expect(place()?.hasAttribute('aria-owns')).toBe(true), 20_000);
    expect(asked).toHaveBeenCalledOnce();
    unmount();
    expect(host.childElementCount).toBe(0);
  });

  it('is not a failure of the page when it cannot be read', async () => {
    const asked = await giveStructure();
    asked.mockRejectedValue(new Error('broken'));
    mount();
    await vi.waitFor(() => expect(structureWarn).toHaveBeenCalledOnce(), 20_000);
    expect(linksWarn).not.toHaveBeenCalled();
    expect(host.querySelector('a')).not.toBeNull();
    expect(failed).not.toHaveBeenCalled();
    expect(textFailed).not.toHaveBeenCalled();
  });
});

describe('mountPage, a page that is only kept', () => {
  const move = (near: boolean) => {
    isNear.set(near);
    tellChange();
  };

  it('has its text, and no drawing until it is near', async () => {
    isNear.set(false);
    const render = vi.spyOn(await pdf.getPage(1), 'render');
    const unmount = mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    expect(render).not.toHaveBeenCalled();
    expect(canvas()).toBeNull();
    const layer = host.querySelector('.wj-pdf-text');
    move(true);
    await drawn(793);
    expect([...sheet().children]).toEqual([canvas(), layer]);
    unmount();
    expect(host.childElementCount).toBe(0);
  });

  it('frees its drawing and keeps its text, then is drawn again', async () => {
    mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    const layer = host.querySelector('.wj-pdf-text');
    const first = canvas()!;
    move(false);
    expect(first.width).toBe(0);
    expect([...sheet().children]).toEqual([layer]);
    move(true);
    await drawn(793);
    expect([...sheet().children]).toEqual([canvas(), layer]);
  });

  it('has its text also when it goes away before its first drawing', async () => {
    const page = await pdf.getPage(1);
    const render = vi.spyOn(page, 'render');
    render.mockImplementationOnce((parameters) => {
      render.mockRestore();
      const task = page.render(parameters);
      queueMicrotask(() => move(false));
      return task;
    });
    mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    expect(canvas()).toBeNull();
    expect(failed).not.toHaveBeenCalled();
  });

  it('reads its text in the queue, once', async () => {
    isNear.set(false);
    const queue = new RenderQueue(() => 0);
    const add = vi.spyOn(queue, 'add');
    mount({ queue });
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    move(true);
    await drawn(793);
    move(false);
    await pause(50);
    expect(add.mock.calls.map(([{ kind }]) => kind)).toEqual(['text', 'page']);
  });

  it('has its text with its drawing when it is near again before its turn', async () => {
    isNear.set(false);
    const read = vi.spyOn(await pdf.getPage(1), 'streamTextContent');
    const queue = new RenderQueue(() => 0);
    const held = deferred<void>();
    const hold = (index: number, promise: Promise<unknown>) =>
      queue.add({ kind: 'page', index, start: () => ({ promise, cancel: () => undefined }) });
    hold(0, held.promise);
    mount({ queue });
    await arrived();
    await pause(20);
    move(true);
    // Another page, whose drawing never ends: a text in the queue would wait for it.
    hold(9, new Promise(() => undefined));
    held.resolve();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 5000);
    await pause(50);
    expect(read).toHaveBeenCalledOnce();
  });

  it('reads nothing when it is unmounted while its text waits', async () => {
    isNear.set(false);
    const page = await pdf.getPage(1);
    const read = vi.spyOn(page, 'streamTextContent');
    const queue = new RenderQueue(() => 0);
    const held = deferred<void>();
    queue.add({
      kind: 'page',
      index: 0,
      start: () => ({ promise: held.promise, cancel: () => undefined }),
    });
    const unmount = mount({ queue });
    await arrived();
    await pause(20);
    unmount();
    held.resolve();
    await pause(50);
    expect(read).not.toHaveBeenCalled();
  });

  it('tells of a text that cannot be read', async () => {
    isNear.set(false);
    const cause = new Error('no text');
    vi.spyOn(await pdf.getPage(1), 'streamTextContent').mockImplementation(() => {
      throw cause;
    });
    mount();
    await vi.waitFor(() => expect(textFailed).toHaveBeenCalledExactlyOnceWith(cause), 20_000);
  });
});

describe('mountPage, failures', () => {
  it('tells of a page that is rejected', async () => {
    const cause = new Error('no page');
    vi.spyOn(pdf, 'getPage').mockRejectedValue(cause);
    mount({ timeLimit: 30 });
    await pause(80);
    expect(failed).toHaveBeenCalledExactlyOnceWith(cause);
  });

  it('tells of a page that never arrives, and draws it when it does', async () => {
    const page = await pdf.getPage(1);
    const answer = heldPage();
    mount({ timeLimit: 500 });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce(), 5000);
    expect(String(failed.mock.calls[0][0])).toContain('0.5 seconds');
    expect(canvas()).toBeNull();
    answer.resolve(page);
    await drawn(793);
    expect(sized).toHaveBeenCalledOnce();
    expect(failed).toHaveBeenCalledOnce();
  });

  it('stops counting when the page arrives', async () => {
    const page = await pdf.getPage(1);
    heldPage().resolve(page);
    scale.set(0);
    mount({ timeLimit: 30 });
    await pause(80);
    expect(failed).not.toHaveBeenCalled();
  });

  it('tells once of a page that is not drawn at two scales', async () => {
    const page = await pdf.getPage(1);
    const render = vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    mount();
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    scale.set(2);
    tellChange();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    await pause(20);
    expect(failed).toHaveBeenCalledOnce();
  });

  it('tells again when the page is mounted again', async () => {
    vi.spyOn(pdf, 'getPage').mockRejectedValue(new Error('no page'));
    mount()();
    mount();
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    mount();
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(2));
  });
});

describe('mountPage, a page that waits', () => {
  const isWaiting = () => host.classList.contains('wj-pdf-waiting');
  const move = (near: boolean) => {
    isNear.set(near);
    tellChange();
  };
  /** A page whose drawings cannot be made. */
  async function brokenPage() {
    const page = await pdf.getPage(1);
    return vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
  }

  it('waits from the start until its drawing is in view', async () => {
    const page = await pdf.getPage(1);
    const answer = heldPage();
    mount();
    await pause(0);
    expect(isWaiting()).toBe(true);
    // Neither the page alone nor a scale that is unknown is enough.
    scale.set(0);
    answer.resolve(page);
    await arrived();
    await pause(20);
    expect(isWaiting()).toBe(true);
    scale.set(1);
    tellChange();
    expect(isWaiting()).toBe(true);
    await drawn(793);
    expect(isWaiting()).toBe(false);
  });

  it('waits no more when the first frame is in view', async () => {
    const page = await pdf.getPage(1);
    const task = { promise: new Promise(() => undefined), cancel: () => undefined };
    const render = vi.spyOn(page, 'render').mockReturnValue(task as unknown as RenderTask);
    mount();
    await vi.waitFor(() => expect(render).toHaveBeenCalled());
    expect(isWaiting()).toBe(true);
    (task as unknown as { onFrame: () => void }).onFrame();
    expect(canvas()).not.toBeNull();
    expect(isWaiting()).toBe(false);
  });

  it('does not wait for another drawing while one is in view', async () => {
    mount();
    await drawn(793);
    scale.set(2);
    tellChange();
    expect(isWaiting()).toBe(false);
  });

  it('does not wait for a page that failed', async () => {
    vi.spyOn(pdf, 'getPage').mockRejectedValue(new Error('no page'));
    mount();
    await vi.waitFor(() => expect(failed).toHaveBeenCalled());
    expect(isWaiting()).toBe(false);
  });

  it('waits again when a page arrives after its time limit', async () => {
    const page = await pdf.getPage(1);
    const answer = heldPage();
    mount({ timeLimit: 100 });
    await vi.waitFor(() => expect(failed).toHaveBeenCalled());
    expect(isWaiting()).toBe(false);
    scale.set(0);
    answer.resolve(page);
    await arrived();
    expect(isWaiting()).toBe(true);
  });

  it('waits at each new try of a drawing that failed', async () => {
    const render = await brokenPage();
    mount();
    await vi.waitFor(() => expect(failed).toHaveBeenCalled());
    expect(isWaiting()).toBe(false);
    scale.set(2);
    tellChange();
    expect(isWaiting()).toBe(true);
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    // The failure is told only once, but the page waits no more.
    await vi.waitFor(() => expect(isWaiting()).toBe(false));
    expect(failed).toHaveBeenCalledOnce();
  });

  it('says that it is not shown, until a new try', async () => {
    const render = await brokenPage();
    mount();
    // `false` first: the page may have failed before, and be mounted again.
    await vi.waitFor(() => expect(notShown.mock.calls).toEqual([[false], [true]]));
    scale.set(2);
    tellChange();
    expect(notShown.mock.calls).toEqual([[false], [true], [false]]);
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(notShown).toHaveBeenLastCalledWith(true));
    move(false);
    expect(notShown).toHaveBeenLastCalledWith(false);
  });

  it('is still shown when only a new drawing fails', async () => {
    mount();
    await drawn(793);
    const page = await pdf.getPage(1);
    vi.spyOn(page, 'render').mockImplementation(() => {
      throw new Error('no drawing');
    });
    scale.set(2);
    tellChange();
    await vi.waitFor(() => expect(failed).toHaveBeenCalled());
    expect(notShown.mock.calls).toEqual([[false]]);
  });

  it('says nothing of it for a closed document, nor when it is unmounted', async () => {
    const answer = heldPage();
    const unmount = mount();
    await vi.waitFor(() => expect(notShown.mock.calls).toEqual([[false]]));
    isOpen = false;
    answer.reject(new Error('closed'));
    await pause(0);
    unmount();
    expect(notShown.mock.calls).toEqual([[false]]);
  });

  it('waits only while it is near', async () => {
    isNear.set(false);
    mount();
    await vi.waitFor(() => expect(text()).toBe('Page 1'), 20_000);
    expect(isWaiting()).toBe(false);
    move(true);
    expect(isWaiting()).toBe(true);
    await drawn(793);
    move(false);
    expect(isWaiting()).toBe(false);
    move(true);
    expect(isWaiting()).toBe(true);
  });

  it('waits when it comes near before the page arrives', async () => {
    isNear.set(false);
    heldPage();
    mount();
    await pause(0);
    expect(isWaiting()).toBe(false);
    move(true);
    expect(isWaiting()).toBe(true);
    move(false);
    expect(isWaiting()).toBe(false);
  });

  it('leaves nothing on a host, and does not touch the next page in it', async () => {
    const first = heldPage();
    const unmount = mount();
    await pause(0);
    expect(isWaiting()).toBe(true);
    unmount();
    expect(isWaiting()).toBe(false);
    heldPage();
    mount();
    await pause(0);
    first.reject(new Error('no page'));
    await pause(20);
    expect(isWaiting()).toBe(true);
  });
});

describe('mountPage, after the end', () => {
  it('says nothing when the page is unmounted, and counts no more', async () => {
    const answer = heldPage();
    const unmount = mount({ timeLimit: 30 });
    const removed = vi.spyOn(document, 'removeEventListener');
    unmount();
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    await pause(80);
    answer.reject(new Error('no page'));
    await pause(20);
    expect(failed).not.toHaveBeenCalled();
  });

  it('says nothing when the document is closed, before it is unmounted', async () => {
    const answer = heldPage();
    mount();
    isOpen = false;
    answer.reject(new Error('closed'));
    await pause(20);
    expect(failed).not.toHaveBeenCalled();
  });

  it('does not use a page of a closed document', async () => {
    const page = await pdf.getPage(1);
    const answer = heldPage();
    mount();
    isOpen = false;
    answer.resolve(page);
    await pause(50);
    expect(sized).not.toHaveBeenCalled();
    expect(watches.size).toBe(1);
  });

  it('tells the size also when the page is unmounted, and draws nothing', async () => {
    const page = await pdf.getPage(1);
    const answer = heldPage();
    mount()();
    answer.resolve(page);
    await pause(50);
    expect(sized).toHaveBeenCalledOnce();
    expect(watches.size).toBe(0);
    expect(canvas()).toBeNull();
  });
});

describe('mountPage, the layers of the file', () => {
  it('draws nothing until it knows what to show', async () => {
    layers.set(null);
    mount();
    await arrived();
    await pause(100);
    expect(canvas()).toBeNull();

    layers.set(AS_IN_FILE);
    tellChange();
    await drawn(793);
  });

  it('keeps the drawing there is while it waits', async () => {
    mount();
    await drawn(793);
    const before = canvas();

    layers.set(null);
    tellChange();
    await pause(100);

    expect(canvas()).toBe(before);
  });
});
