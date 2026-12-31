import type { RenderTask } from 'pdfjs-dist';

import type { Drawing } from './render-queue';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

export interface DrawOptions {
  /** Begins to draw, on a canvas that is still empty. */
  readonly begin: () => RenderTask;
  /** The first drawing broke: `begin` is about to be called again. */
  readonly beforeSecond?: () => void;
  /** Whether nobody wants the drawing any more. */
  readonly isStopped: () => boolean;
  /** In milliseconds, for the two attempts together. */
  readonly timeLimit?: number;
}

/** Draws a page. It fails after the time limit, or when the second attempt fails too. */
export function drawInTime(options: DrawOptions): Drawing {
  const { begin, beforeSecond, isStopped, timeLimit = TIME_LIMIT } = options;
  let task: RenderTask | null = null;
  let late: Error | null = null;

  const attempt = async () => {
    task = begin();
    await task.promise;
  };
  const run = async () => {
    const stopTimeLimit = startTimeLimit(timeLimit, () => {
      late = new Error(`The page was not drawn in ${timeLimit / 1000} seconds.`);
      task?.cancel();
    });
    try {
      await attempt().catch((cause: unknown) => {
        if (late || isStopped() || !task?.isWorkerRendering) {
          throw cause;
        }
        // The render worker may have died. If so, pdf.js now draws on the main thread.
        beforeSecond?.();
        return attempt();
      });
    } catch (cause) {
      throw late ?? cause;
    } finally {
      stopTimeLimit();
    }
  };
  return { promise: run(), cancel: () => task?.cancel() };
}
