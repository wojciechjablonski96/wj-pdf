import type { WjPdfDocumentOutline, WjPdfOutlineEntry, WjPdfOutlineStatus } from './outline';
import { MANY_ROWS, OutlineTree, TYPING_TIME, type TreeKey } from './outline-tree';
import { signal } from './signals';
import { resolveTexts } from './texts';
import type { Watch } from './watch';

interface Options {
  readonly open?: boolean;
  readonly url?: string;
}

const entry = (
  title: string,
  children: readonly WjPdfOutlineEntry[] = [],
  { open = false, url }: Options = {},
): WjPdfOutlineEntry => ({ title, bold: false, italic: false, url: url ?? null, open, children });

/** The entries that go nowhere are those whose title ends with "!". */
class FakeOutline implements WjPdfDocumentOutline {
  readonly status = signal<WjPdfOutlineStatus>('ready');
  readonly entries = signal<readonly WjPdfOutlineEntry[]>([]);
  readonly current = signal<WjPdfOutlineEntry | null>(null);
  readonly gone: string[] = [];

  constructor(entries: readonly WjPdfOutlineEntry[] = []) {
    this.entries.set(entries);
  }

  load(): void {
    this.status.set('ready');
  }

  pageOf({ title, url }: WjPdfOutlineEntry): number | null {
    return title.endsWith('!') || url ? null : 1;
  }

  goTo({ title }: WjPdfOutlineEntry): void {
    this.gone.push(title);
  }
}

/** One of each: two levels below the first, one that goes nowhere, one with an address. */
function book() {
  const deep = entry('2.1.1 Deep');
  const inner = entry('2.1 Inner', [deep]);
  const second = entry('2 Second', [inner, entry('2.2 Last')], { open: true });
  const part = entry('Part!', [entry('Élan')]);
  const site = entry('Site', [entry('Below')], { url: 'https://example.com/' });
  const all = [entry('1 First'), second, part, site];
  return { all, first: all[0], second, inner, deep, part, site };
}

function treeOf(entries: readonly WjPdfOutlineEntry[]) {
  const outline = new FakeOutline(entries);
  const used = signal<WjPdfDocumentOutline>(outline);
  const openEntries = signal<ReadonlySet<WjPdfOutlineEntry> | null>(null);
  const tree = new OutlineTree(used, openEntries);
  const press = (key: string, more: Partial<TreeKey> = {}) =>
    tree.press({ key, altKey: false, ctrlKey: false, metaKey: false, ...more });
  const titles = () => tree.rows().map((row) => row.entry.title);
  const inUse = () => tree.stop()?.entry.title;
  return { outline, used, openEntries, tree, press, titles, inUse };
}

/** Runs what follows a signal when the test says. */
function watchByHand() {
  const checks: (() => void)[] = [];
  const watch: Watch = (read, act) => {
    let last: unknown = checks;
    checks.push(() => {
      const now = read();
      if (!Object.is(now, last)) {
        last = now;
        act(now);
      }
    });
    return () => checks.splice(0);
  };
  return { watch, tell: () => checks.forEach((check) => check()) };
}

describe('OutlineTree, the rows', () => {
  it('has those of the open branches, as the file asks', () => {
    const { tree } = treeOf(book().all);
    const rows = tree.rows().map(({ entry: { title }, level, position, count, isOpen }) => {
      return [title, level, position, count, isOpen];
    });
    expect(rows).toEqual([
      ['1 First', 1, 1, 4, null],
      ['2 Second', 1, 2, 4, true],
      ['2.1 Inner', 2, 1, 2, false],
      ['2.2 Last', 2, 2, 2, null],
      ['Part!', 1, 3, 4, false],
      ['Site', 1, 4, 4, false],
    ]);
  });

  it('keeps the choice of the file for what is in a closed branch', () => {
    const inner = entry('inner', [entry('leaf')], { open: true });
    const outer = entry('outer', [inner]);
    const { tree, titles } = treeOf([outer]);
    expect(titles()).toEqual(['outer']);
    tree.toggle(outer);
    expect(titles()).toEqual(['outer', 'inner', 'leaf']);
  });

  it.each([
    [MANY_ROWS, MANY_ROWS],
    [MANY_ROWS + 1, 1],
  ])('of %i rows that the file asks for shows %i', (asked, shown) => {
    const children = Array.from({ length: asked - 1 }, (_, index) => entry(`${index}`));
    const { tree } = treeOf([entry('all', children, { open: true })]);
    expect(tree.rows()).toHaveLength(shown);
  });

  it('shows what the app opens, also all of it', () => {
    const { all, second, inner, part, site } = book();
    const { openEntries, titles } = treeOf(all);
    openEntries.set(new Set());
    expect(titles()).toEqual(['1 First', '2 Second', 'Part!', 'Site']);
    openEntries.set(new Set([second, inner, part, site]));
    expect(titles()).toHaveLength(9);
  });

  it('says where an address goes', () => {
    const { tree } = treeOf(book().all);
    expect(tree.rows().map((row) => row.host)).toEqual([
      ...Array.from({ length: tree.rows().length - 1 }, () => null),
      'example.com',
    ]);
  });

  it('can be as deep as the file wants', () => {
    let top = entry('0');
    for (let level = 1; level < 5000; level++) {
      top = entry(`${level}`, [top]);
    }
    const { openEntries, tree } = treeOf([top]);
    const all = new Set<WjPdfOutlineEntry>();
    for (let each: WjPdfOutlineEntry | undefined = top; each; each = each.children.at(0)) {
      all.add(each);
    }
    openEntries.set(all);
    expect(tree.rows().at(-1)?.level).toBe(5000);
  });

  it('tells the app what the reader opens and closes', () => {
    const { all, second, inner } = book();
    const { openEntries, tree } = treeOf(all);
    tree.toggle(inner);
    expect(openEntries()).toEqual(new Set([second, inner]));
    tree.toggle(second);
    expect(openEntries()).toEqual(new Set([inner]));
  });

  it('leaves an entry without children as it is', () => {
    const { all, first } = book();
    const { openEntries, tree } = treeOf(all);
    tree.toggle(first);
    expect(openEntries()).toBeNull();
  });
});

describe('OutlineTree, another document', () => {
  it('goes back to what the file asks', () => {
    const { outline, openEntries, tree } = treeOf(book().all);
    const { watch, tell } = watchByHand();
    tree.attach(watch);
    tell();
    openEntries.set(new Set());
    tell();
    expect(openEntries()).toEqual(new Set());

    outline.entries.set([]);
    tell();
    expect(openEntries()).toBeNull();
  });

  it('keeps what the app gives to a tree that it makes again', () => {
    const { all, inner } = book();
    const { openEntries, tree } = treeOf(all);
    const { watch, tell } = watchByHand();
    openEntries.set(new Set([inner]));
    tree.attach(watch);
    tell();
    expect(openEntries()).toEqual(new Set([inner]));
  });

  it('keeps what the app gives before the outline is read', () => {
    const { all, inner } = book();
    const { openEntries, outline, tree } = treeOf([]);
    const { watch, tell } = watchByHand();
    openEntries.set(new Set([inner]));
    tree.attach(watch);
    tell();
    outline.entries.set(all);
    tell();
    expect(openEntries()).toEqual(new Set([inner]));
  });

  it('does not close all when what the app gives is of another document', () => {
    const { openEntries, titles } = treeOf(book().all);
    openEntries.set(new Set([book().second]));
    expect(titles()).toHaveLength(6);
  });
});

describe('OutlineTree, the mark and the row in use', () => {
  it('marks the current entry, or the nearest parent that is shown', () => {
    const { all, second, deep } = book();
    const { outline, openEntries, tree } = treeOf(all);
    expect(tree.mark()).toBeNull();
    outline.current.set(deep);
    expect(tree.mark()?.entry.title).toBe('2.1 Inner');
    openEntries.set(new Set());
    expect(tree.mark()?.entry).toBe(second);
  });

  it('stops on the first row, or on the mark, until the reader uses one', () => {
    const { all, first, part } = book();
    const { outline, tree, inUse } = treeOf(all);
    expect(inUse()).toBe('1 First');
    outline.current.set(part);
    expect(inUse()).toBe('Part!');
    tree.use(first);
    expect(inUse()).toBe('1 First');
  });

  it('goes to the nearest parent that is shown when its branch closes', () => {
    const { all, second, inner, deep } = book();
    const { openEntries, tree, inUse } = treeOf(all);
    tree.toggle(inner);
    tree.use(deep);
    tree.toggle(second);
    expect(inUse()).toBe('2 Second');
    openEntries.set(new Set([second]));
    expect(inUse()).toBe('2.1 Inner');
  });

  it('forgets the row in use with its document', () => {
    const { all, inner } = book();
    const { outline, tree, inUse } = treeOf(all);
    tree.use(inner);
    outline.entries.set(book().all);
    expect(inUse()).toBe('1 First');
    outline.entries.set([]);
    expect(tree.stop()).toBeNull();
  });
});

describe('OutlineTree, the keys', () => {
  it('goes up and down, and stops at the ends', () => {
    const { press, inUse } = treeOf(book().all);
    expect(press('ArrowUp')).toBe('done');
    expect(inUse()).toBe('1 First');
    press('ArrowDown');
    press('ArrowDown');
    expect(inUse()).toBe('2.1 Inner');
    press('ArrowUp');
    expect(inUse()).toBe('2 Second');
    press('End');
    expect(inUse()).toBe('Site');
    press('ArrowDown');
    expect(inUse()).toBe('Site');
    press('Home');
    expect(inUse()).toBe('1 First');
  });

  it('opens with Right, and then goes to the first child', () => {
    const { all, inner } = book();
    const { tree, press, inUse, titles } = treeOf(all);
    tree.use(inner);
    press('ArrowRight');
    expect([inUse(), titles().length]).toEqual(['2.1 Inner', 7]);
    press('ArrowRight');
    expect(inUse()).toBe('2.1.1 Deep');
    press('ArrowRight');
    expect(inUse()).toBe('2.1.1 Deep');
  });

  it('goes to the parent with Left, and closes what is open', () => {
    const { all, inner } = book();
    const { tree, press, inUse, titles } = treeOf(all);
    tree.use(inner);
    press('ArrowLeft');
    expect(inUse()).toBe('2 Second');
    press('ArrowLeft');
    expect([inUse(), titles().length]).toEqual(['2 Second', 4]);
    press('ArrowLeft');
    expect(inUse()).toBe('2 Second');
  });

  it.each(['Enter', ' '])('goes to the place of the entry with "%s"', (key) => {
    const { outline, press } = treeOf(book().all);
    expect(press(key)).toBe('done');
    expect(outline.gone).toEqual(['1 First']);
  });

  it('opens and closes with Enter an entry that goes nowhere', () => {
    const { all, part } = book();
    const { outline, tree, press, titles } = treeOf(all);
    tree.use(part);
    press('Enter');
    expect(titles()).toHaveLength(7);
    press('Enter');
    expect(titles()).toHaveLength(6);
    expect(outline.gone).toEqual([]);
  });

  it('leaves an address to the link, and its branch to Right', () => {
    const { all, site } = book();
    const { tree, press, titles } = treeOf(all);
    tree.use(site);
    expect(press('Enter')).toBe('link');
    expect(titles()).toHaveLength(6);
    press('ArrowRight');
    expect(titles()).toHaveLength(7);
  });

  it.each(['altKey', 'ctrlKey', 'metaKey'] as const)('leaves alone a key with %s', (name) => {
    const { press, inUse } = treeOf(book().all);
    for (const key of ['ArrowDown', 'End', 'Enter', 's']) {
      expect(press(key, { [name]: true })).toBeNull();
    }
    expect(inUse()).toBe('1 First');
  });

  it.each(['Tab', 'Escape', 'F5', 'Dead', '*'])('leaves alone "%s"', (key) => {
    expect(treeOf(book().all).press(key)).toBeNull();
  });

  it('does nothing without rows', () => {
    expect(treeOf([]).press('ArrowDown')).toBeNull();
  });
});

describe('OutlineTree, typing', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const chapters = () =>
    treeOf(['Chapter 1', 'Chapter 2', 'Index', 'Évora', '', 'index of names'].map((t) => entry(t)));

  it('goes to the next row that begins so, and starts again after the last one', () => {
    const { press, inUse } = chapters();
    expect(press('c')).toBe('done');
    expect(inUse()).toBe('Chapter 2');
    vi.advanceTimersByTime(TYPING_TIME + 1);
    press('c');
    expect(inUse()).toBe('Chapter 1');
  });

  it('takes a blank as a letter, and stays where it is while that is enough', () => {
    const { outline, press, inUse } = chapters();
    for (const key of 'chapter 2') {
      press(key);
      vi.advanceTimersByTime(TYPING_TIME - 1);
    }
    expect(inUse()).toBe('Chapter 2');
    expect(outline.gone).toEqual([]);
  });

  it.each(['Shift', 'CapsLock', 'AltGraph', 'Dead'])('goes on after %s', (key) => {
    const { press, inUse } = chapters();
    press('i');
    press('n');
    expect(press(key)).toBeNull();
    press('D');
    press('E');
    press('X');
    press(' ');
    expect(inUse()).toBe('index of names');
  });

  it('does not look at capitals and accents', () => {
    const { press, inUse } = chapters();
    press('E');
    expect(inUse()).toBe('Évora');
    vi.advanceTimersByTime(TYPING_TIME + 1);
    press('I');
    expect(inUse()).toBe('index of names');
  });

  it('stays where it is when no row begins so', () => {
    const { press, inUse } = chapters();
    expect(press('x')).toBe('done');
    expect(inUse()).toBe('Chapter 1');
  });

  it('goes to the entry with a blank after the time', () => {
    const { outline, press } = chapters();
    press('c');
    vi.advanceTimersByTime(TYPING_TIME + 1);
    press(' ');
    expect(outline.gone).toEqual(['Chapter 2']);
  });

  it('ends with any other key', () => {
    const { press, inUse } = chapters();
    press('c');
    press('Home');
    press('i');
    expect(inUse()).toBe('Index');
  });
});

describe('OutlineTree, the line instead of the rows', () => {
  const texts = resolveTexts();

  it.each([
    ['idle', ''],
    ['loading', texts.loading],
    ['ready', texts.noOutline],
    ['failed', texts.outlineFailed],
  ] as const)('says while it is %s: "%s"', (status, line) => {
    const { outline, tree } = treeOf([]);
    outline.status.set(status);
    expect(tree.line(texts)).toBe(line);
  });

  it('says nothing with the rows', () => {
    expect(treeOf(book().all).tree.line(texts)).toBe('');
  });
});
