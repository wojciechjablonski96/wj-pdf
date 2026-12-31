/**
 * How long a drawing may take, in milliseconds. pdf.js waits for ever for data that was lost, or
 * for a worker that died, and the pages after this one would wait too.
 */
export const TIME_LIMIT = 30_000;

/**
 * Calls `expired` once, after the time, unless it is stopped before. Browsers pause the drawing in
 * a hidden tab: the time does not pass there, and starts again when the tab is shown.
 */
export function startTimeLimit(milliseconds: number, expired: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', restart);
  };
  const restart = () => {
    clearTimeout(timer);
    if (!document.hidden) {
      timer = setTimeout(() => {
        stop();
        expired();
      }, milliseconds);
    }
  };

  document.addEventListener('visibilitychange', restart);
  restart();
  return stop;
}
