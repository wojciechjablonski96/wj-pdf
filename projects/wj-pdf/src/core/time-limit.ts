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
