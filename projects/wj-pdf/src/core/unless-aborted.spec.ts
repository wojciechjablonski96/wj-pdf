import { deferred } from '../../testing/deferred';
import { unlessAborted } from './unless-aborted';

describe('unlessAborted', () => {
  it('gives what comes, or its error', async () => {
    const { signal } = new AbortController();
    await expect(unlessAborted(signal, Promise.resolve(7))).resolves.toBe(7);
    await expect(unlessAborted(signal, Promise.reject(new Error('Lost')))).rejects.toThrow('Lost');
  });

  it('does not wait for what may never come', async () => {
    const stopping = new AbortController();
    const result = unlessAborted(stopping.signal, new Promise(() => undefined));
    stopping.abort(new Error('Stopped'));
    await expect(result).rejects.toThrow('Stopped');
  });

  it('gives up at once when it was already stopped, and its late error is not heard', async () => {
    const late = deferred<void>();
    const result = unlessAborted(AbortSignal.abort(new Error('Stopped')), late.promise);
    await expect(result).rejects.toThrow('Stopped');
    late.reject(new Error('Late'));
    // An unhandled error makes the run fail.
    await new Promise((resolve) => setTimeout(resolve));
  });
});
