import { deferred } from '../../testing/deferred';
import { WjPdfError } from './errors';
import type { WjPdfStatus } from './loader';
import type { WjPdfPrintProgress } from './print';
import { PrintCommands } from './print-commands';
import { signal } from './signals';

/** What the toolbar sees of a viewer, without a document: the test decides how far the print is. */
class FakeViewer {
  readonly status = signal<WjPdfStatus>('ready');
  readonly printing = signal<WjPdfPrintProgress | null>(null);
  readonly focused = signal(false);
  readonly count = signal(99);
  readonly answers: ReturnType<typeof deferred<boolean>>[] = [];
  cancelled = 0;

  pagesToPrint(): readonly number[] {
    return Array.from({ length: this.count() }, (_, index) => index + 1);
  }

  print(): Promise<boolean> {
    const answer = deferred<boolean>();
    this.answers.push(answer);
    this.printing.set({ done: 0, total: this.count() });
    return answer.promise;
  }

  /** As the true one: it ends without a window. */
  cancelPrint(): void {
    this.cancelled++;
    this.printing.set(null);
    this.answers.at(-1)?.resolve(false);
  }
}

function commandsOf(count = 99) {
  const viewer = new FakeViewer();
  viewer.count.set(count);
  const current = signal(viewer);
  return { viewer, current, print: new PrintCommands(current) };
}

const never = (error: WjPdfError) => expect.unreachable(String(error));
const settled = () => new Promise((resolve) => setTimeout(resolve));

describe('PrintCommands, one print', () => {
  it('prints, and says how far it is', async () => {
    const { viewer, print } = commandsOf();
    expect(print.canPrint()).toBe(true);
    expect(print.isOpen()).toBe(false);
    expect(print.start(never)).toBe(true);
    expect(print.canPrint()).toBe(false);
    expect(print.isOpen()).toBe(true);
    expect(print.preparing()).toEqual({ page: 1, total: 99 });
    expect(print.percent()).toBe(0);
    viewer.printing.set({ done: 49, total: 99 });
    expect(print.preparing()).toEqual({ page: 50, total: 99 });
    expect(print.percent()).toBe(49);
    viewer.printing.set({ done: 99, total: 99 });
    expect(print.preparing()).toEqual({ page: 99, total: 99 });
    // Now the window of the browser comes.
    viewer.printing.set(null);
    expect(print.isOpen()).toBe(false);
    expect(print.isPrepared()).toBe(true);
    expect(print.canPrint()).toBe(false);
    viewer.answers[0].resolve(true);
    await settled();
    expect(print.canPrint()).toBe(true);
    expect(print.isPrepared()).toBe(true);
    print.forget();
    expect(print.isPrepared()).toBe(false);
  });

  it('says to a screen reader the beginning, each quarter and the end', () => {
    const { viewer, print } = commandsOf(10);
    print.start(never);
    const pages: (number | undefined)[] = [];
    for (let done = 0; done <= 10; done++) {
      viewer.printing.set({ done, total: 10 });
      pages.push(print.spokenPage()?.page);
    }
    expect(pages).toEqual([1, 1, 1, 4, 4, 6, 6, 6, 9, 9, 10]);
    const last = print.spokenPage();
    viewer.printing.set({ done: 10, total: 10 });
    // The same one, or it would be said twice.
    expect(print.spokenPage()).toBe(last);
    expect(print.isPrepared()).toBe(false);
  });

  it('stops', async () => {
    const { viewer, print } = commandsOf();
    print.start(never);
    print.cancel();
    expect(viewer.cancelled).toBe(1);
    expect([print.isOpen(), print.isPrepared()]).toEqual([false, false]);
    // Another one begins before the first has told that it is over.
    expect(print.start(never)).toBe(true);
    await settled();
    expect(print.isOpen()).toBe(true);
    expect(viewer.answers).toHaveLength(2);
  });

  it('is over when the app stops it', async () => {
    const { viewer, print } = commandsOf();
    print.start(never);
    viewer.cancelPrint();
    await settled();
    expect([print.isOpen(), print.isPrepared()]).toEqual([false, false]);
    expect(print.canPrint()).toBe(true);
  });

  it('says why it could not', async () => {
    const { viewer, print } = commandsOf();
    const failures: WjPdfError[] = [];
    print.start((error) => failures.push(error));
    viewer.printing.set(null);
    viewer.answers[0].reject(new Error('no memory'));
    await settled();
    expect(failures).toHaveLength(1);
    expect(failures[0]).toBeInstanceOf(WjPdfError);
    expect([print.isPrepared(), print.canPrint()]).toEqual([false, true]);
  });
});

describe('PrintCommands, what is not of the toolbar', () => {
  it.each<WjPdfStatus>(['idle', 'loading', 'password', 'failed'])(
    'does nothing while the status is %s',
    (status) => {
      const { viewer, print } = commandsOf();
      viewer.status.set(status);
      expect(print.canPrint()).toBe(false);
      expect(print.start(never)).toBe(false);
      expect(viewer.answers).toHaveLength(0);
    },
  );

  it('does nothing without a page to print', () => {
    const { print } = commandsOf(0);
    expect(print.canPrint()).toBe(false);
    expect(print.start(never)).toBe(false);
  });

  it('shows nothing of the print of the app, and does not stop it', () => {
    const { viewer, print } = commandsOf();
    void viewer.print();
    expect(print.canPrint()).toBe(false);
    expect(print.start(never)).toBe(false);
    expect([print.isOpen(), print.isPrepared()]).toEqual([false, false]);
    expect(print.spokenPage()).toBeNull();
    print.cancel();
    expect(viewer.cancelled).toBe(0);
  });

  it('stays with the viewer where it began', () => {
    const { viewer, current, print } = commandsOf();
    print.start(never);
    current.set(new FakeViewer());
    viewer.printing.set({ done: 7, total: 99 });
    expect(print.preparing()).toEqual({ page: 8, total: 99 });
    print.cancel();
    expect(viewer.cancelled).toBe(1);
    expect(current().cancelled).toBe(0);
  });
});

describe('PrintCommands, many pages', () => {
  it('asks over 500 pages only', () => {
    const few = commandsOf(500);
    few.print.start(never);
    expect(few.print.question()).toBeNull();
    expect(few.viewer.answers).toHaveLength(1);
    const many = commandsOf(501);
    expect(many.print.start(never)).toBe(true);
    expect(many.print.question()).toBe(501);
    expect(many.print.isOpen()).toBe(true);
    expect(many.viewer.answers).toHaveLength(0);
  });

  it('prints when the reader wants it', () => {
    const { viewer, print } = commandsOf(501);
    expect(print.confirm(never)).toBe(false);
    print.start(never);
    expect(print.confirm(never)).toBe(true);
    expect(print.question()).toBeNull();
    expect(print.preparing()).toEqual({ page: 1, total: 501 });
    expect(print.confirm(never)).toBe(false);
    expect(viewer.answers).toHaveLength(1);
  });

  it('takes the question away with the reader, and with the document', () => {
    const { viewer, print } = commandsOf(501);
    print.start(never);
    print.cancel();
    expect(print.isOpen()).toBe(false);
    expect(viewer.cancelled).toBe(0);
    print.start(never);
    viewer.status.set('loading');
    expect(print.isOpen()).toBe(false);
    print.forget();
    viewer.status.set('ready');
    expect(print.isOpen()).toBe(false);
  });

  it('does not ask again by itself after the app has printed', async () => {
    const { viewer, print } = commandsOf(501);
    print.start(never);
    expect(print.question()).toBe(501);
    void viewer.print();
    expect(print.question()).toBeNull();
    viewer.cancelPrint();
    await settled();
    expect(print.canPrint()).toBe(true);
    expect(print.question()).toBeNull();
  });

  it('does not ask any more when the app wants fewer pages', () => {
    const { viewer, print } = commandsOf(501);
    print.start(never);
    expect(print.question()).toBe(501);
    viewer.count.set(2);
    expect(print.question()).toBeNull();
    expect(print.confirm(never)).toBe(false);
  });
});
