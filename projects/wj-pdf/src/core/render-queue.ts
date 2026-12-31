import type { PageRange } from './layout';

/**
 * Something being drawn, or a text being read. After `cancel`, `promise` settles soon: with `false` or
 * an error, unless it was already finished.
 */
export interface Drawing {
  readonly promise: Promise<unknown>;
  cancel(): void;
}

export interface RenderJob {
  /**
   * What the reader sees comes first: `text` is that of a page far from the window, `print` a sheet of
   * paper.
   */
  readonly kind: 'page' | 'text' | 'thumbnail' | 'print';
  /** The page, from 0. */
  readonly index: number;
  /** Begins to draw, when the turn comes. */
  start(): Drawing;
}

/** A job, from when it is added. */
interface Turn extends RenderJob {
  drawing: Drawing | null;
  /** A page took its place: it goes back among those that wait. */
  isInterrupted: boolean;
  isRemoved: boolean;
}

const KINDS: readonly RenderJob['kind'][] = ['page', 'text', 'thumbnail', 'print'];

/** Whether it gives its place to the pages, and nobody waits for it. */
const canWait = ({ kind }: RenderJob) => kind === 'thumbnail' || kind === 'print';

/**
 * The drawings of one viewer, one at a time (D5): by kind, then those in the window, then the nearest to
 * the current page, and the next one before the previous one. The order is decided at each turn, because
 * the reader moves while the jobs wait. A job tells of its own errors: here they only end it.
 * A thumbnail and a sheet to print give their place to a page or a text, also when that is still on its
 * way.
 */
export class RenderQueue {
  private readonly waiting = new Set<Turn>();
  private running: Turn | null = null;
  /** The pages on their way, whose drawings are not here yet. */
  private readonly expected = new Set<symbol>();
  private readonly resting = new Set<() => void>();

  /** `current` gives the page where the reader is, from 0, and `seen` those in the window. */
  constructor(
    private readonly current: () => number,
    private readonly seen: () => PageRange = () => ({ first: 0, end: 0 }),
  ) {}

  /** Returns what cancels the job, whether it waits or is being drawn. */
  add(job: RenderJob): () => void {
    const turn: Turn = { ...job, drawing: null, isInterrupted: false, isRemoved: false };
    this.waiting.add(turn);
    // Later, so that the jobs added together are ordered before the first one begins.
    queueMicrotask(() => this.next());
    return () => {
      this.waiting.delete(turn);
      turn.isRemoved = true;
      turn.drawing?.cancel();
    };
  }

  /**
   * A page will be drawn: `rest` waits for it, and what can wait too. Returns what to call when its job
   * is here, or never comes.
   */
  expect(): () => void {
    const one = Symbol();
    this.expected.add(one);
    queueMicrotask(() => this.next());
    return () => {
      this.expected.delete(one);
      // Later, as in `add`: the other pages may be about to add their jobs.
      queueMicrotask(() => this.next());
    };
  }

  /** Settles when there is nothing to draw but what can wait, or after `limit` milliseconds. */
  rest(limit: number): Promise<void> {
    if (this.isIdle()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const end = () => {
        clearTimeout(timer);
        this.resting.delete(end);
        resolve();
      };
      const timer = setTimeout(end, limit);
      this.resting.add(end);
    });
  }

  private async next(): Promise<void> {
    this.endRest();
    if (this.running) {
      this.interrupt(this.running);
      return;
    }
    const turn = this.first();
    if (!turn) {
      return;
    }
    this.waiting.delete(turn);
    this.running = turn;
    turn.isInterrupted = false;
    let isOver = false;
    try {
      turn.drawing = turn.start();
      isOver = (await turn.drawing.promise) !== false;
    } catch {
      // The next one is drawn all the same.
    }
    this.running = null;
    if (turn.isInterrupted && !isOver && !turn.isRemoved) {
      this.waiting.add(turn);
    }
    void this.next();
  }

  private interrupt(turn: Turn): void {
    if (canWait(turn) && !turn.isInterrupted && !this.isIdle()) {
      turn.isInterrupted = true;
      turn.drawing?.cancel();
    }
  }

  /** Whether there is only what can wait, or nothing. */
  private isIdle(): boolean {
    const isDrawing = !!this.running && !canWait(this.running);
    return !isDrawing && this.expected.size === 0 && [...this.waiting].every(canWait);
  }

  private endRest(): void {
    if (this.isIdle()) {
      this.resting.forEach((end) => end());
    }
  }

  private first(): Turn | undefined {
    const [current, seen] = [this.current(), this.seen()];
    let best: Turn | undefined;
    for (const turn of this.waiting) {
      if (!best || compare(turn, best, current, seen) < 0) {
        best = turn;
      }
    }
    return best && canWait(best) && this.expected.size > 0 ? undefined : best;
  }
}

function compare(a: RenderJob, b: RenderJob, current: number, seen: PageRange): number {
  if (a.kind !== b.kind) {
    return KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind);
  }
  const [isSeen, isOtherSeen] = [a, b].map(({ index }) => index >= seen.first && index < seen.end);
  if (isSeen !== isOtherSeen) {
    return isSeen ? -1 : 1;
  }
  return Math.abs(a.index - current) - Math.abs(b.index - current) || b.index - a.index;
}
