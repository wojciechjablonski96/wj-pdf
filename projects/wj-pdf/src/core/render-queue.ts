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

  private async next(): Promise<void> {
    const job = this.first();
    if (this.isBusy || !job) {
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
