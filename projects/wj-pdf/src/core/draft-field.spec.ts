import { DraftField, type Field } from './draft-field';

const panel = document.createElement('div');
const app = document.createElement('div');
const NAME = { id: 'name' };
const COMMENT = { id: 'comment' };
const ended = vi.fn<(of: object, text: string | null) => void>();
let draft: DraftField<object>;

beforeEach(() => {
  app.append(panel);
  document.body.append(app);
  panel.innerHTML = '<button>Other</button>';
  draft = new DraftField(panel, ended);
});

afterEach(() => {
  draft.destroy();
  app.remove();
  ended.mockReset();
});

const other = () => panel.querySelector('button')!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function field(kind: 'input' | 'textarea' = 'textarea'): Field {
  const element = document.createElement(kind);
  panel.append(element);
  return element;
}

function press(element: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  element.dispatchEvent(event);
  return event;
}

describe('DraftField, what is in it', () => {
  it('has the focus, and a name is selected', () => {
    const name = field('input');
    draft.show(name, NAME, 'Mine');
    expect([name.value, name.selectionStart, name.selectionEnd]).toEqual(['Mine', 0, 4]);
    expect(document.activeElement).toBe(name);
    const comment = field();
    draft.show(comment, COMMENT, 'Why?');
    expect([comment.value, document.activeElement]).toEqual(['Why?', comment]);
    // The one before has ended.
    expect(ended.mock.calls).toEqual([[NAME, null]]);
  });

  it('follows the app only until the reader writes', () => {
    const comment = field();
    draft.show(comment, COMMENT, 'one');
    draft.show(comment, COMMENT, 'two');
    expect(comment.value).toBe('two');
    comment.value = 'mine';
    draft.show(comment, COMMENT, 'three');
    expect(comment.value).toBe('mine');
    draft.end(true);
    expect(ended.mock.calls).toEqual([[COMMENT, 'mine']]);
  });

  it('is not a change when the browser writes the ends of the lines its way', () => {
    draft.show(field(), COMMENT, 'one\r\ntwo');
    draft.end(true);
    expect(ended.mock.calls).toEqual([[COMMENT, null]]);
  });

  it('goes on in the field that takes its place', async () => {
    const before = field();
    draft.show(before, COMMENT, 'one');
    before.value = 'mine';
    before.setSelectionRange(2, 3);
    before.remove();
    const after = field();
    draft.show(after, COMMENT, 'two');
    await settle();
    expect([after.value, after.selectionStart, after.selectionEnd]).toEqual(['mine', 2, 3]);
    expect(document.activeElement).toBe(after);
    expect(ended).not.toHaveBeenCalled();
    draft.end(true);
    expect(ended.mock.calls).toEqual([[COMMENT, 'mine']]);
  });

  it('has what the app has in the field that takes its place, when the reader wrote nothing', () => {
    const before = field();
    draft.show(before, COMMENT, 'one');
    before.remove();
    const after = field();
    draft.show(after, COMMENT, 'two');
    expect(after.value).toBe('two');
  });
});

describe('DraftField, how it ends', () => {
  it.each([
    ['input', 'Enter', 'mine'],
    ['input', 'Escape', null],
    ['textarea', 'Escape', 'mine'],
  ] as const)('in an %s with %s', (kind, key, text) => {
    const heard = vi.fn();
    app.addEventListener('keydown', heard, { once: true });
    const element = field(kind);
    draft.show(element, NAME, 'one');
    element.value = 'mine';
    expect(press(element, key).defaultPrevented).toBe(true);
    expect(ended.mock.calls).toEqual([[NAME, text]]);
    // Or it would also close a dialog of the app.
    expect(heard).not.toHaveBeenCalled();
    app.removeEventListener('keydown', heard);
  });

  it('not with the other keys, nor with those of who composes a word', async () => {
    const name = field('input');
    draft.show(name, NAME, 'one');
    press(name, 'a');
    press(name, 'Enter', { isComposing: true });
    name.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    name.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    // In WebKit it comes after, and does not say that it is of the word.
    press(name, 'Enter');
    press(other(), 'Escape');
    expect(ended).not.toHaveBeenCalled();
    const comment = field();
    draft.show(comment, COMMENT, '');
    ended.mockReset();
    await settle();
    expect(press(comment, 'Enter').defaultPrevented).toBe(false);
    expect(ended).not.toHaveBeenCalled();
  });

  it('when the reader leaves it, but not for another window', async () => {
    const comment = field();
    draft.show(comment, COMMENT, 'one');
    comment.value = 'mine';
    comment.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await settle();
    expect(ended).not.toHaveBeenCalled();
    other().focus();
    await settle();
    expect(ended.mock.calls).toEqual([[COMMENT, 'mine']]);
  });

  it('after the click that leaves it, or what is under the pointer would move', async () => {
    const comment = field();
    draft.show(comment, COMMENT, 'one');
    other().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    other().focus();
    await settle();
    expect(ended).not.toHaveBeenCalled();
    window.dispatchEvent(new MouseEvent('mouseup'));
    expect(ended).not.toHaveBeenCalled();
    await settle();
    expect(ended).toHaveBeenCalledOnce();
  });

  it('once, and with the panel', () => {
    const comment = field();
    draft.show(comment, COMMENT, 'one');
    comment.value = 'mine';
    draft.destroy();
    draft.end(true);
    expect(ended.mock.calls).toEqual([[COMMENT, 'mine']]);
  });
});
