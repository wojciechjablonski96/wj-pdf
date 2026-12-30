import type { WjPdfHit, WjPdfSearch, WjPdfSearchStatus } from './search';
import { SearchRules, TYPING } from './search-rules';
import { computed, signal } from './signals';
import { resolveTexts } from './texts';
import type { Watch } from './watch';

const TEXTS = resolveTexts();
const format = (value: number) => value.toLocaleString('en');

/** A search that answers what the test says. */
class FakeSearch implements WjPdfSearch {
  readonly query = signal('');
  readonly matchCase = signal(false);
  readonly matchAccents = signal(false);
  readonly wholeWord = signal(false);
  readonly highlightAll = signal(true);
  readonly hits = signal<readonly WjPdfHit[]>([]);
  readonly current = signal<number | null>(null);
  readonly status = signal<WjPdfSearchStatus>('idle');
  readonly missing = signal(0);
  /** The moves asked, each with the query of that moment. */
  readonly moves: string[] = [];

  next(): void {
    this.moves.push(`next ${this.query()}`);
  }

  previous(): void {
    this.moves.push(`previous ${this.query()}`);
  }

  found(count: number, current: number | null = null): void {
    this.hits.set(Array.from({ length: count }, (_, i) => ({ page: i + 1, start: 0, end: 1 })));
    this.current.set(current);
    this.status.set('done');
  }
}

function made(isOpenAtStart = false) {
  const search = new FakeSearch();
  const viewer = signal({ search: search as WjPdfSearch });
  const isOpen = signal(isOpenAtStart);
  const rules = new SearchRules(viewer, isOpen);
  const checks = new Set<() => void>();
  const watch: Watch = (read, act) => {
    const value = computed(read);
    let last: unknown = checks;
    const check = () => {
      const now = value();
      if (!Object.is(now, last)) {
        last = now;
        act(now);
      }
    };
    checks.add(check);
    return () => void checks.delete(check);
  };
  const stop = rules.attach(watch);
  const settle = () => checks.forEach((check) => check());
  settle();
  return { search, viewer, isOpen, rules, stop, settle };
}

describe('SearchRules', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  it('searches a moment after the last letter, and goes to the first hit', () => {
    const { search, rules } = made();
    rules.open();
    rules.type('c');
    vi.advanceTimersByTime(TYPING - 1);
    rules.type('cat');
    vi.advanceTimersByTime(TYPING - 1);
    expect(search.query()).toBe('');
    vi.advanceTimersByTime(1);
    expect(search.moves).toEqual(['next cat']);
  });

  it('does not move when the text is again the one before', () => {
    const { search, rules } = made();
    rules.open();
    rules.type('cat');
    vi.runAllTimers();
    rules.type('cats');
    rules.type('cat');
    vi.runAllTimers();
    expect(search.moves).toEqual(['next cat']);
  });

  it('does not wait when the reader asks, and then goes on or back', () => {
    const { search, rules } = made();
    rules.open();
    rules.type('cat');
    rules.go('next');
    vi.runAllTimers();
    rules.go('next');
    rules.type('dog');
    rules.go('previous');
    expect(search.moves).toEqual(['next cat', 'next cat', 'previous dog']);
  });

  it('shows what the app writes, but not over what the reader is writing', () => {
    const { search, rules, settle } = made();
    rules.open();
    search.query.set('by the app');
    settle();
    expect(rules.text()).toBe('by the app');
    rules.type('cat');
    vi.runAllTimers();
    rules.type('cats');
    settle();
    expect(rules.text()).toBe('cats');
    search.query.set('again');
    settle();
    vi.runAllTimers();
    expect([rules.text(), search.query()]).toEqual(['again', 'again']);
  });

  it('takes the marks away when it closes, and keeps the text for the next time', () => {
    const { search, isOpen, rules, settle } = made();
    rules.open();
    rules.type('cat');
    rules.close();
    vi.runAllTimers();
    settle();
    expect([isOpen(), search.query(), rules.text()]).toEqual([false, '', 'cat']);
    rules.open();
    settle();
    expect([search.query(), rules.text(), search.moves]).toEqual(['cat', 'cat', []]);
  });

  it('leaves there the query that the app writes while it closes', () => {
    const { search, isOpen, rules, settle } = made();
    rules.open();
    rules.type('cat');
    vi.runAllTimers();
    isOpen.set(false);
    search.query.set('dog');
    settle();
    expect(search.query()).toBe('dog');
  });

  it('opens with what the app wrote meanwhile', () => {
    const { search, isOpen, rules, settle } = made();
    rules.open();
    rules.type('cat');
    rules.go('next');
    isOpen.set(false);
    settle();
    expect(search.query()).toBe('');
    search.query.set('dog');
    settle();
    expect(rules.text()).toBe('cat');
    isOpen.set(true);
    settle();
    expect([search.query(), rules.text()]).toEqual(['dog', 'dog']);
  });

  it('is open from the start with the query of the app', () => {
    const { search, rules, viewer, settle } = made(true);
    expect(rules.text()).toBe('');
    const other = new FakeSearch();
    search.query.set('cat');
    settle();
    viewer.set({ search: other });
    settle();
    expect([search.query(), other.query(), rules.text()]).toEqual(['', 'cat', 'cat']);
  });

  it('leaves no marks when the toolbar goes away', () => {
    const { search, rules, stop } = made();
    rules.open();
    rules.type('cat');
    rules.go('next');
    rules.type('cats');
    stop();
    vi.runAllTimers();
    expect(search.query()).toBe('');
    expect(search.moves).toEqual(['next cat']);
  });

  it('leaves the query of the app alone when it was never open', () => {
    const { search, stop, settle } = made();
    search.query.set('of the app');
    settle();
    stop();
    expect(search.query()).toBe('of the app');
  });

  it('looks again after a switch, but not for the marks alone', () => {
    const { search, rules } = made();
    rules.open();
    rules.type('cat');
    rules.toggle('matchCase');
    rules.toggle('matchAccents');
    rules.toggle('wholeWord');
    expect(search.moves).toEqual(['next cat', 'next cat', 'next cat']);
    rules.toggle('highlightAll');
    expect(search.moves).toHaveLength(3);
    expect([search.matchCase(), search.matchAccents(), search.wholeWord()]).toEqual([
      true,
      true,
      true,
    ]);
    expect(search.highlightAll()).toBe(false);
  });

  it('cannot go on without a text, nor when nothing was found', () => {
    const { search, rules } = made();
    rules.open();
    expect(rules.canGo()).toBe(false);
    rules.type('cat');
    search.status.set('searching');
    expect(rules.canGo()).toBe(true);
    search.found(0);
    expect(rules.canGo()).toBe(false);
    search.found(1);
    expect(rules.canGo()).toBe(true);
  });
});

describe('SearchRules, what it says', () => {
  it('says where the reader is', () => {
    const { search, rules } = made(true);
    const said = () => rules.result(TEXTS, format);
    expect(said()).toBe('');
    search.status.set('searching');
    expect(said()).toBe('Searching');
    search.found(1200, 2);
    expect(said()).toBe('3 of 1,200');
    // The app wrote the query, or the bar has just opened again: no hit is the current one.
    search.current.set(null);
    expect(said()).toBe('0 of 1,200');
    search.current.set(2);
    search.status.set('searching');
    search.missing.set(4);
    expect(said()).toBe('3 of 1,200');
    search.status.set('done');
    expect(said()).toBe('3 of 1,200, pages not searched: 4');
    search.found(0);
    expect(said()).toBe('No results, pages not searched: 4');
  });

  it('is read aloud with the page, after the reader and the search have ended', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { search, rules } = made(true);
    const said = () => rules.spoken(TEXTS, format);
    search.found(12, 2);
    expect(said()).toBe('3 of 12, page 3');
    rules.type('cat');
    expect(said()).toBe('');
    vi.runAllTimers();
    expect(said()).toBe('3 of 12, page 3');
    search.status.set('searching');
    expect(said()).toBe('');
    search.found(0);
    expect(said()).toBe('No results');
    vi.useRealTimers();
  });
});
