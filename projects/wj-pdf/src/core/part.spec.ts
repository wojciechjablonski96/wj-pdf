import { deferred } from '../../testing/deferred';
import { Part } from './part';

const failed = vi.fn<(cause: unknown) => void>();

afterEach(() => failed.mockReset());

it('downloads nothing by itself, and once for who asks', async () => {
  const load = vi.fn(async () => 'module');
  const part = new Part(load, failed);
  expect(load).not.toHaveBeenCalled();
  expect(await Promise.all([part.get(), part.get()])).toEqual(['module', 'module']);
  expect(await part.get()).toBe('module');
  expect(load).toHaveBeenCalledOnce();
  expect(failed).not.toHaveBeenCalled();
});

it('gives null when the download fails, tells it once, and tries again at the next use', async () => {
  const cause = new Error('No network');
  const load = vi.fn(async () => 'module').mockRejectedValueOnce(cause);
  load.mockRejectedValueOnce(cause);
  const part = new Part(load, failed);
  expect(await Promise.all([part.get(), part.get()])).toEqual([null, null]);
  expect(load).toHaveBeenCalledOnce();
  expect(await part.get()).toBeNull();
  expect(await part.get()).toBe('module');
  expect(load).toHaveBeenCalledTimes(3);
  expect(failed.mock.calls).toEqual([[cause]]);
});

it('one that comes back late serves who has asked meanwhile', async () => {
  const answer = deferred<string>();
  const part = new Part(() => answer.promise, failed);
  const [first, second] = [part.get(), part.get()];
  answer.resolve('module');
  expect(await first).toBe('module');
  expect(await second).toBe('module');
});
