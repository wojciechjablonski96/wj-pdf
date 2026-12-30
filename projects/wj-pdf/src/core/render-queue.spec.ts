import { RenderQueue, type RenderJob } from './render-queue';

/** Lets everything that is ready run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('RenderQueue', () => {
  let current: number;
  let queue: RenderQueue;
  /** What was drawn, or was being drawn, in order. */
  let started: string[];
  let cancelled: string[];
  let end: Map<string, () => void>;

  beforeEach(() => {
    current = 0;
    queue = new RenderQueue(() => current);
    started = [];
    cancelled = [];
    end = new Map();
  });

  function add(index: number, kind: RenderJob['kind'] = 'page'): () => void {
    const name = `${kind} ${index}`;
    return queue.add({
      kind,
      index,
      start: () => {
        started.push(name);
        let fail: (cause: Error) => void;
        const promise = new Promise<void>((resolve, reject) => {
          end.set(name, resolve);
          fail = reject;
        });
        const cancel = () => {
          cancelled.push(name);
          fail(new Error('cancelled'));
        };
        return { promise, cancel };
      },
    });
  }

  async function finish(name: string): Promise<void> {
    end.get(name)!();
    await settle();
  }

  async function finishAll(): Promise<void> {
    await settle();
    // It grows while it is read.
    for (const name of started) {
      await finish(name);
    }
  }

  it('draws the nearest to the current page, and the next before the previous', async () => {
    current = 5;
    [3, 4, 5, 6, 7].forEach((index) => add(index));
    await finishAll();
    expect(started).toEqual(['page 5', 'page 6', 'page 4', 'page 7', 'page 3']);
  });

  it('draws pages before thumbnails, however far', async () => {
    add(0, 'thumbnail');
    add(1, 'thumbnail');
    add(40);
    await finishAll();
    expect(started).toEqual(['page 40', 'thumbnail 0', 'thumbnail 1']);
  });

  it('reads the texts of the selected pages after all the pages, and before the thumbnails', async () => {
    current = 5;
    add(5, 'thumbnail');
    [2, 3, 4].forEach((index) => add(index, 'text'));
    add(40);
    await finishAll();
    expect(started).toEqual(['page 40', 'text 4', 'text 3', 'text 2', 'thumbnail 5']);
  });

  it('draws one at a time, and looks at the current page at each turn', async () => {
    [0, 1, 8, 9].forEach((index) => add(index));
    await settle();
    expect(started).toEqual(['page 0']);
    current = 9;
    await finish('page 0');
    expect(started).toEqual(['page 0', 'page 9']);
  });

  it('keeps a page and a thumbnail of the same number apart', async () => {
    const cancelPage = add(3);
    add(3, 'thumbnail');
    cancelPage();
    await finishAll();
    expect(started).toEqual(['thumbnail 3']);
  });

  it('forgets a job cancelled while it waits', async () => {
    add(0);
    const cancel = add(1);
    await settle();
    cancel();
    await finishAll();
    expect(started).toEqual(['page 0']);
    expect(cancelled).toEqual([]);
  });

  it('stops a job cancelled while it is drawn, and goes on', async () => {
    const cancel = add(0);
    add(1);
    await settle();
    cancel();
    await settle();
    expect(cancelled).toEqual(['page 0']);
    expect(started).toEqual(['page 0', 'page 1']);
  });

  it('goes on after a job that fails, also at its start', async () => {
    const start = () => {
      throw new Error('broken');
    };
    queue.add({ kind: 'page', index: 0, start });
    queue.add({
      kind: 'page',
      index: 1,
      start: () => ({ promise: Promise.reject(new Error('broken')), cancel: () => undefined }),
    });
    add(2);
    await finishAll();
    expect(started).toEqual(['page 2']);
  });

  it('rests when all is drawn, and at once when there is nothing', async () => {
    let isResting = false;
    await queue.rest(10_000);
    add(0);
    add(1);
    const rest = queue.rest(10_000).then(() => (isResting = true));
    await settle();
    expect(isResting).toBe(false);
    await finishAll();
    await rest;
    expect(started).toEqual(['page 0', 'page 1']);
  });

  it('rests after the drawings that are on their way', async () => {
    const [first, second] = [queue.expect(), queue.expect()];
    let isResting = false;
    const rest = queue.rest(10_000).then(() => (isResting = true));
    first();
    first();
    await settle();
    expect(isResting).toBe(false);
    add(0);
    second();
    await settle();
    expect(isResting).toBe(false);
    await finishAll();
    await rest;
  });

  it('rests after a while when a job does not end', async () => {
    add(0);
    await settle();
    await queue.rest(5);
    expect(started).toEqual(['page 0']);
  });

  it('starts again after it was empty', async () => {
    add(0);
    await finishAll();
    add(1);
    await finishAll();
    expect(started).toEqual(['page 0', 'page 1']);
  });
});
