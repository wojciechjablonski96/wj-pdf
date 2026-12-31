import { FinePointer } from './fine-pointer';

afterEach(() => vi.restoreAllMocks());

/** What the browser answers, which can change. */
class FakeQuery extends EventTarget {
  matches = false;

  turn(matches: boolean): void {
    this.matches = matches;
    this.dispatchEvent(new Event('change'));
  }
}

it('follows the pointers of the reader until it is stopped', () => {
  const query = new FakeQuery();
  const ask = vi
    .spyOn(globalThis, 'matchMedia')
    .mockReturnValue(query as unknown as MediaQueryList);
  const pointer = new FinePointer();
  expect(pointer.isThere()).toBe(false);
  query.matches = true;
  const stop = pointer.attach();
  expect(ask).toHaveBeenCalledExactlyOnceWith('(any-pointer: fine)');
  expect(pointer.isThere()).toBe(true);
  query.turn(false);
  expect(pointer.isThere()).toBe(false);
  stop();
  query.turn(true);
  expect(pointer.isThere()).toBe(false);
});
