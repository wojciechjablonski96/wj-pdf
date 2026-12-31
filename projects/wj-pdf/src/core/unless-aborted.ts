/** What `result` gives, or an error as soon as the signal is aborted: `result` may never settle any more. */
export function unlessAborted<T>(signal: AbortSignal, result: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const giveUp = () => reject(signal.reason as Error);
    if (signal.aborted) {
      giveUp();
      // Nobody waits for it any more, and its error is nobody's.
      result.catch(() => undefined);
      return;
    }
    signal.addEventListener('abort', giveUp);
    result.finally(() => signal.removeEventListener('abort', giveUp)).then(resolve, reject);
  });
}
