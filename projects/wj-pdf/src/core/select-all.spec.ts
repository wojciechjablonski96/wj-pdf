import { isAllSelected, isSelectAllKey, selectAll } from './select-all';

let app: HTMLElement;
let scroller: HTMLElement;

beforeEach(() => {
  app = document.body.appendChild(document.createElement('div'));
  app.innerHTML = '<p>before</p><div><div>one <b>two</b></div></div><p>after</p>';
  scroller = app.querySelector('div')!;
});

afterEach(() => {
  document.getSelection()!.removeAllRanges();
  app.remove();
});

const selection = () => document.getSelection()!;

describe('selectAll', () => {
  it('selects the content of the scroller only', () => {
    selectAll(scroller);
    expect(String(selection()).trim()).toBe('one two');
    expect(isAllSelected(selection(), scroller)).toBe(true);
  });

  it('is no longer so when the reader changes it', () => {
    selectAll(scroller);
    selection().extend(scroller.querySelector('b')!.firstChild!, 1);
    expect(isAllSelected(selection(), scroller)).toBe(false);
    selection().removeAllRanges();
    expect(isAllSelected(selection(), scroller)).toBe(false);
    expect(isAllSelected(null, scroller)).toBe(false);
  });

  it('is not the same as a selection of the whole app', () => {
    selection().selectAllChildren(app);
    expect(isAllSelected(selection(), scroller)).toBe(false);
  });
});

describe('isSelectAllKey', () => {
  function pressed(init: KeyboardEventInit, target: Element = scroller): boolean {
    let isOurs = false;
    const heard = (event: KeyboardEvent) => (isOurs = isSelectAllKey(event));
    scroller.addEventListener('keydown', heard, { once: true });
    const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, ...init });
    target.dispatchEvent(event);
    return isOurs;
  }

  it.each<[string, KeyboardEventInit, boolean]>([
    ['Ctrl+A', { key: 'a', ctrlKey: true }, true],
    ['Cmd+A', { key: 'a', metaKey: true }, true],
    ['Ctrl+A with the capitals locked', { key: 'A', ctrlKey: true }, true],
    ['Ctrl and the A of a Russian keyboard', { key: 'ф', code: 'KeyA', ctrlKey: true }, true],
    ['Ctrl+Q of a French keyboard', { key: 'q', code: 'KeyA', ctrlKey: true }, false],
    ['A', { key: 'a' }, false],
    ['Ctrl+Shift+A', { key: 'A', ctrlKey: true, shiftKey: true }, false],
    ['AltGr+A', { key: 'a', ctrlKey: true, altKey: true }, false],
    ['Ctrl+C', { key: 'c', ctrlKey: true }, false],
  ])('answers to %s', (_, init, isOurs) => {
    expect(pressed(init)).toBe(isOurs);
  });

  it.each(['<input />', '<textarea></textarea>', '<p contenteditable>text</p>'])(
    'leaves the key to %s of the app',
    (html) => {
      const holder = scroller.appendChild(document.createElement('div'));
      holder.innerHTML = html;
      expect(pressed({ key: 'a', ctrlKey: true }, holder.firstElementChild!)).toBe(false);
      const shadow = holder.attachShadow({ mode: 'open' });
      shadow.innerHTML = html;
      expect(pressed({ key: 'a', ctrlKey: true }, shadow.firstElementChild!)).toBe(false);
    },
  );
});
