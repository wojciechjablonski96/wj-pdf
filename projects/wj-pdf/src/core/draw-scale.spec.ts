import { DrawScale } from './draw-scale';

describe('DrawScale', () => {
  let scale: DrawScale;
  let ratio: number;
  /** The queries on the pixel ratio that somebody listens to. */
  let queries: Map<string, () => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    ratio = 1;
    queries = new Map();
    vi.stubGlobal('matchMedia', (query: string) => ({
      addEventListener: (_: string, listener: () => void) => queries.set(query, listener),
      removeEventListener: (_: string, listener: () => void) => {
        if (queries.get(query) === listener) {
          queries.delete(query);
        }
      },
    }));
    vi.spyOn(window, 'devicePixelRatio', 'get').mockImplementation(() => ratio);
    scale = new DrawScale();
  });

  afterEach(() => {
    scale.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function moveToScreen(next: number): void {
    const [[query, changed]] = queries;
    queries.delete(query);
    ratio = next;
    changed();
  }

  it('is unknown at first, then the first zoom at once', () => {
    expect(scale.value()).toBe(0);
    scale.follow(1.5);
    expect(scale.value()).toBe(1.5);
  });

  it('tells the pixel ratio of the screen', () => {
    expect(scale.ratio()).toBe(1);
    moveToScreen(2);
    expect(scale.ratio()).toBe(2);
  });

  it('waits until the zoom stays still for 150 ms', () => {
    scale.follow(1);
    scale.follow(2);
    vi.advanceTimersByTime(149);
    scale.follow(3);
    vi.advanceTimersByTime(149);
    expect(scale.value()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(scale.value()).toBe(3);
  });

  it('takes the first zoom of a new document at once', () => {
    scale.follow(1);
    scale.follow(2);
    scale.reset();
    expect(scale.value()).toBe(0);
    scale.follow(4);
    expect(scale.value()).toBe(4);
    vi.runAllTimers();
    expect(scale.value()).toBe(4);
  });

  it('includes the pixel ratio, and follows it from screen to screen', () => {
    ratio = 2;
    scale.follow(1.5);
    expect(scale.value()).toBe(3);
    moveToScreen(1);
    vi.runAllTimers();
    expect(scale.value()).toBe(1.5);
    moveToScreen(3);
    vi.runAllTimers();
    expect(scale.value()).toBe(4.5);
    expect([...queries.keys()]).toEqual(['(resolution: 3dppx)']);
  });

  it('stops', () => {
    scale.follow(1);
    scale.follow(2);
    scale.destroy();
    vi.runAllTimers();
    expect(scale.value()).toBe(1);
    expect(queries.size).toBe(0);
  });

  it('stops also after a change of screen', () => {
    moveToScreen(2);
    scale.destroy();
    expect(queries.size).toBe(0);
  });
});
