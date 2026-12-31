import { undoKey } from './undo-keys';

describe('undoKey', () => {
  let place: HTMLElement;

  beforeEach(() => {
    place = document.body.appendChild(document.createElement('div'));
  });

  afterEach(() => place.remove());

  function pressed(init: KeyboardEventInit, target: Element = place) {
    let key: 'undo' | 'redo' | null = null;
    place.addEventListener('keydown', (event) => (key = undoKey(event)), { once: true });
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init }),
    );
    return key;
  }

  it.each<[string, KeyboardEventInit, 'undo' | 'redo' | null]>([
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'undo'],
    ['Cmd+Z', { key: 'z', metaKey: true }, 'undo'],
    ['Ctrl+Z with the capitals locked', { key: 'Z', ctrlKey: true }, 'undo'],
    ['Ctrl and the Z of a Russian keyboard', { key: 'я', code: 'KeyZ', ctrlKey: true }, 'undo'],
    ['Ctrl+Y of a German keyboard', { key: 'y', code: 'KeyZ', ctrlKey: true }, 'redo'],
    ['Ctrl+Y', { key: 'y', ctrlKey: true }, 'redo'],
    ['Ctrl+Shift+Z', { key: 'Z', ctrlKey: true, shiftKey: true }, 'redo'],
    ['Cmd+Shift+Z', { key: 'z', metaKey: true, shiftKey: true }, 'redo'],
    ['Cmd+Y, which is of the browser', { key: 'y', metaKey: true }, null],
    ['Z', { key: 'z' }, null],
    ['Ctrl+Alt+Z', { key: 'z', ctrlKey: true, altKey: true }, null],
    ['Ctrl+Z while a word is composed', { key: 'z', ctrlKey: true, isComposing: true }, null],
    ['Ctrl+A', { key: 'a', ctrlKey: true }, null],
  ])('answers to %s', (_, init, key) => {
    expect(pressed(init)).toBe(key);
  });

  it('leaves the key to a field, and to who has used it', () => {
    const field = place.appendChild(document.createElement('input'));
    expect(pressed({ key: 'z', ctrlKey: true }, field)).toBeNull();
    const button = place.appendChild(document.createElement('button'));
    button.addEventListener('keydown', (event) => event.preventDefault());
    expect(pressed({ key: 'z', ctrlKey: true }, button)).toBeNull();
  });
});
