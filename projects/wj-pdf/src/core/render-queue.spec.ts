import type { PageRange } from './layout';
import { RenderQueue, type RenderJob } from './render-queue';

/** Lets everything that is ready run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

let current: number;
let seen: PageRange;
let queue: RenderQueue;
/** What was drawn, or was being drawn, in order. */
let started: string[];
let cancelled: string[];
let end: Map<string, () => void>;

beforeEach(() => {
  current = 0;
  seen = { first: 0, end: 0 };
  queue = new RenderQueue(
    () => current,
    () => seen,
  );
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

describe('RenderQueue', () => {
  it('draws the nearest to the current page, and the next before the previous', async () => {
    current = 5;
    [3, 4, 5, 6, 7].forEach((index) => add(index));
    await finishAll();
    expect(started).toEqual(['page 5', 'page 6', 'page 4', 'page 7', 'page 3']);
  });

  it('draws what is in the window first, also when another page is nearer', async () => {
    current = 2;
    seen = { first: 1, end: 6 };
    [0, 1, 2, 3, 4, 5, 6].forEach((index) => add(index));
    await finishAll();
    expect(started).toEqual([3, 4, 2, 5, 6, 1, 7].map((page) => `page ${page - 1}`));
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

  it('orders the pages that arrive together before the first one begins', async () => {
    current = 5;
    const [first, second] = [queue.expect(), queue.expect()];
    add(3);
    first();
    add(5);
    second();
    await finishAll();
    expect(started).toEqual(['page 5', 'page 3']);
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

  it('knows a drawing that was cancelled without an error', async () => {
    let starts = 0;
    let settleIt: (isOver: boolean) => void;
    queue.add({
      kind: 'thumbnail',
      index: 0,
      start: () => {
        starts++;
        const promise = new Promise<boolean>((resolve) => (settleIt = resolve));
        return { promise, cancel: () => settleIt(false) };
      },
    });
    await settle();
    add(1);
    await settle();
    await finish('page 1');
    expect(starts).toBe(2);
  });
});

describe('RenderQueue, with a sheet to print being drawn', () => {
  beforeEach(async () => {
    add(0, 'print');
    await settle();
  });

  it('interrupts it for a page, and draws it again after', async () => {
    add(7);
    await settle();
    expect(cancelled).toEqual(['print 0']);
    await finishAll();
    expect(started).toEqual(['print 0', 'page 7', 'print 0']);
  });

  it('does not interrupt it for a thumbnail', async () => {
    add(1, 'thumbnail');
    await settle();
    expect(cancelled).toEqual([]);
  });

  it('interrupts it for a page on its way, and waits for it', async () => {
    const here = queue.expect();
    await settle();
    expect(cancelled).toEqual(['print 0']);
    expect(started).toEqual(['print 0']);
    here();
    await finishAll();
    expect(started).toEqual(['print 0', 'print 0']);
  });

  it('does not make who waits for the pages wait', async () => {
    let isResting = false;
    void queue.rest(60_000).then(() => (isResting = true));
    await settle();
    expect(isResting).toBe(true);
  });
});

describe('RenderQueue, with a thumbnail being drawn', () => {
  let remove: () => void;

  beforeEach(async () => {
    remove = add(0, 'thumbnail');
    await settle();
  });

  it('interrupts it for a page, and draws it again after', async () => {
    add(7);
    await settle();
    expect(cancelled).toEqual(['thumbnail 0']);
    await finishAll();
    expect(started).toEqual(['thumbnail 0', 'page 7', 'thumbnail 0']);
  });

  it('interrupts it for a text, and not for another thumbnail', async () => {
    add(1, 'thumbnail');
    await settle();
    expect(cancelled).toEqual([]);
    add(9, 'text');
    await finishAll();
    expect(started).toEqual(['thumbnail 0', 'text 9', 'thumbnail 0', 'thumbnail 1']);
  });

  it('interrupts it for a page on its way, and begins none until it is here', async () => {
    const here = queue.expect();
    add(1, 'thumbnail');
    await settle();
    expect(cancelled).toEqual(['thumbnail 0']);
    expect(started).toEqual(['thumbnail 0']);
    add(7);
    here();
    await finishAll();
    expect(started).toEqual(['thumbnail 0', 'page 7', 'thumbnail 0', 'thumbnail 1']);
  });

  it('goes on when no page follows the expectation', async () => {
    queue.expect()();
    await finishAll();
    const never = queue.expect();
    add(1, 'thumbnail');
    await settle();
    expect(started).not.toContain('thumbnail 1');
    never();
    await finishAll();
    expect(started.at(-1)).toBe('thumbnail 1');
  });

  it('does not draw again one that was removed while it was interrupted', async () => {
    add(7);
    remove();
    await finishAll();
    expect(started).toEqual(['thumbnail 0', 'page 7']);
  });

  it('does not draw again one that finished in the same moment', async () => {
    add(7);
    end.get('thumbnail 0')!();
    await finishAll();
    expect(started).toEqual(['thumbnail 0', 'page 7']);
  });

  it('is not interrupted for a sheet to print, which comes after', async () => {
    add(1, 'print');
    add(1, 'thumbnail');
    await settle();
    expect(cancelled).toEqual([]);
    await finishAll();
    expect(started).toEqual(['thumbnail 0', 'thumbnail 1', 'print 1']);
  });

  it('does not make who waits for the pages wait', async () => {
    add(1, 'thumbnail');
    await queue.rest(10_000);
    add(7);
    let isResting = false;
    const rest = queue.rest(10_000).then(() => (isResting = true));
    await settle();
    expect(isResting).toBe(false);
    await finish('page 7');
    await rest;
    expect(started).toEqual(['thumbnail 0', 'page 7', 'thumbnail 0']);
  });
});
