/** Something being drawn, or a text being read. After `cancel`, `promise` settles soon. */
export interface Drawing {
  readonly promise: Promise<unknown>;
  cancel(): void;
}

export interface RenderJob {
  /** What the reader sees comes first: `text` is that of a page far from the window. */
  readonly kind: 'page' | 'text' | 'thumbnail';
  /** The page, from 0. */
  readonly index: number;
  /** Begins to draw, when the turn comes. */
  start(): Drawing;
}

const KINDS: readonly RenderJob['kind'][] = ['page', 'text', 'thumbnail'];

/**
 * The drawings of one viewer, one at a time (D5): by kind, then the nearest to the
 * current page, and the next one before the previous one. The order is decided at each turn,
 * because the reader moves while the jobs wait. A job tells of its own errors: here they only end it.
 */
export class RenderQueue {
  private readonly waiting = new Set<RenderJob>();
  private isBusy = false;
  /** The pages on their way, whose drawings are not here yet. */
  private readonly expected = new Set<symbol>();
  private readonly resting = new Set<() => void>();

  /** `current` gives the page where the reader is, from 0. */
  constructor(private readonly current: () => number) {}

  /** Returns what cancels the job, whether it waits or is being drawn. */
  add(job: RenderJob): () => void {
    let drawing: Drawing | null = null;
    const turn: RenderJob = { ...job, start: () => (drawing = job.start()) };
    this.waiting.add(turn);
    // Later, so that the jobs added together are ordered before the first one begins.
    queueMicrotask(() => this.next());
    return () => {
      this.waiting.delete(turn);
      drawing?.cancel();
    };
  }

  /** A drawing will come: `rest` waits for it too. Returns what to call when it is here, or never comes. */
  expect(): () => void {
    const one = Symbol();
    this.expected.add(one);
    return () => {
      this.expected.delete(one);
      this.endRest();
    };
  }

  /** Settles when there is nothing to draw, or after `limit` milliseconds. */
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
    const job = this.first();
    if (this.isBusy) {
      return;
    }
    if (!job) {
      this.endRest();
      return;
    }
    this.waiting.delete(job);
    this.isBusy = true;
    try {
      await job.start().promise;
    } catch {
      // The next one is drawn all the same.
    }
    this.isBusy = false;
    void this.next();
  }

  private isIdle(): boolean {
    return !this.isBusy && this.waiting.size === 0 && this.expected.size === 0;
  }

  private endRest(): void {
    if (this.isIdle()) {
      this.resting.forEach((end) => end());
    }
  }

  private first(): RenderJob | undefined {
    const current = this.current();
    let best: RenderJob | undefined;
    for (const job of this.waiting) {
      if (!best || compare(job, best, current) < 0) {
        best = job;
      }
    }
    return best;
  }
}

function compare(a: RenderJob, b: RenderJob, current: number): number {
  if (a.kind !== b.kind) {
    return KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind);
  }
  return Math.abs(a.index - current) - Math.abs(b.index - current) || b.index - a.index;
}
