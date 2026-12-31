import { followPrintKey, isPrintKey } from './print-key';

const press = (init: KeyboardEventInit) =>
  new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

afterEach(() => vi.restoreAllMocks());

describe('isPrintKey', () => {
  it.each<[string, KeyboardEventInit, boolean]>([
    ['Ctrl+P', { key: 'p', ctrlKey: true }, true],
    ['Cmd+P', { key: 'p', metaKey: true }, true],
    ['Ctrl+P with the capitals locked', { key: 'P', ctrlKey: true }, true],
    ['Ctrl and the P of a Russian keyboard', { key: 'з', code: 'KeyP', ctrlKey: true }, true],
    ['P', { key: 'p' }, false],
    ['Ctrl+Shift+P', { key: 'P', ctrlKey: true, shiftKey: true }, false],
    ['Ctrl+Alt+P', { key: 'p', ctrlKey: true, altKey: true }, false],
    ['Ctrl+P while a word is composed', { key: 'p', ctrlKey: true, isComposing: true }, false],
    ['Ctrl+O', { key: 'o', ctrlKey: true }, false],
  ])('answers to %s', (_, init, isIt) => {
    expect(isPrintKey(press(init))).toBe(isIt);
  });

  it.each<[string, string, KeyboardEventInit, boolean]>([
    ['Ctrl+P', 'Windows NT 10.0; Win64; x64', { ctrlKey: true }, true],
    [
      'Ctrl+P, which moves the cursor,',
      'Macintosh; Intel Mac OS X 10_15_7',
      { ctrlKey: true },
      false,
    ],
    ['Cmd+P', 'Macintosh; Intel Mac OS X 10_15_7', { metaKey: true }, true],
  ])('in a field, answers to %s on %s', (_, system, init, isIt) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(`Mozilla/5.0 (${system})`);
    const field = document.body.appendChild(document.createElement('textarea'));
    const answers: boolean[] = [];
    field.addEventListener('keydown', (event) => answers.push(isPrintKey(event)));
    field.dispatchEvent(press({ key: 'p', ...init }));
    field.remove();
    expect(answers).toEqual([isIt]);
  });
});

describe('followPrintKey', () => {
  it('stops the print of the browser only when the key is ours, and until its end', () => {
    let isOurs = true;
    const heard = vi.fn(() => isOurs);
    const stop = followPrintKey(heard);
    const send = (init: KeyboardEventInit = { key: 'p', ctrlKey: true }) => {
      const event = press(init);
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(send()).toBe(true);
    expect(send({ key: 'o', ctrlKey: true })).toBe(false);
    isOurs = false;
    expect(send()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    isOurs = true;
    expect(send()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('leaves the key to who has used it', () => {
    const heard = vi.fn(() => true);
    const stop = followPrintKey(heard);
    const button = document.body.appendChild(document.createElement('button'));
    button.addEventListener('keydown', (event) => event.preventDefault());
    button.dispatchEvent(press({ key: 'p', ctrlKey: true }));
    expect(heard).not.toHaveBeenCalled();
    button.remove();
    stop();
  });
});
