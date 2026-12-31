import { GridFocus } from './grid-focus';

const panel = document.createElement('div');
const outside = document.createElement('button');
let focus: GridFocus;

const row = (name: string, count = 3) => {
  const names = Array.from({ length: count }, (_none, index) => `${name}${index + 1}`);
  const buttons = names.map((one) => `<button tabindex="-1">${one}</button>`).join('');
  return `<div role="row" data-row="${name}">${buttons}</div>`;
};
const button = (name: string) =>
  [...panel.querySelectorAll('button')].find(({ textContent }) => textContent === name)!;
const rowOf = (name: string) => panel.querySelector(`[data-row="${name}"]`)!;
const focused = () => document.activeElement?.textContent;
/** What `Tab` stops on. */
const stops = () => [...panel.querySelectorAll('[tabindex="0"]')].map((one) => one.textContent);

function press(key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  panel.innerHTML = `
    <div role="grid" id="one">${row('a')}${row('b', 1)}${row('c')}</div>
    <div role="grid" id="two"><div role="row">Heading</div>${row('d', 2)}</div>`;
  document.body.append(panel, outside);
  focus = new GridFocus(panel);
  focus.check();
});

afterEach(() => {
  focus.destroy();
  panel.remove();
  outside.remove();
});

describe('GridFocus, the keys', () => {
  it('Tab stops once in each grid', () => {
    expect(stops()).toEqual(['a1', 'd1']);
    button('c2').focus();
    expect(stops()).toEqual(['c2', 'd1']);
    focus.check();
    expect(stops()).toEqual(['c2', 'd1']);
  });

  it.each([
    ['a1', 'ArrowDown', 'b1'],
    ['a1', 'ArrowUp', 'a1'],
    ['a3', 'ArrowDown', 'b1'],
    ['c1', 'ArrowDown', 'c1'],
    ['a1', 'ArrowRight', 'a2'],
    ['a3', 'ArrowRight', 'a3'],
    ['a2', 'ArrowLeft', 'a1'],
    ['a1', 'ArrowLeft', 'a1'],
    ['a2', 'End', 'a3'],
    ['a3', 'Home', 'a1'],
    ['d1', 'ArrowUp', 'd1'],
  ])('from %s, %s goes to %s', (from, key, to) => {
    button(from).focus();
    expect(press(key)).toBe(true);
    expect(focused()).toBe(to);
  });

  it('go the way they point, from right to left too', () => {
    panel.dir = 'rtl';
    button('a2').focus();
    press('ArrowLeft');
    expect(focused()).toBe('a3');
    press('ArrowRight');
    press('ArrowRight');
    expect(focused()).toBe('a1');
    panel.removeAttribute('dir');
  });

  it('go to the ends of the grid with Ctrl', () => {
    button('b1').focus();
    press('End', { ctrlKey: true });
    expect(focused()).toBe('c3');
    press('Home', { ctrlKey: true });
    expect(focused()).toBe('a1');
  });

  it('are left to the others when they are not for the grid', () => {
    button('a1').focus();
    expect(press('a')).toBe(false);
    expect(press('ArrowDown', { ctrlKey: true })).toBe(false);
    expect(press('ArrowDown', { shiftKey: true })).toBe(false);
    expect(focused()).toBe('a1');
    button('b1').outerHTML = '<input>';
    panel.querySelector('input')!.focus();
    expect(press('ArrowDown')).toBe(false);
  });

  it('show a row that is out of sight', () => {
    panel.style.cssText = 'height: 1.5rem; overflow: auto';
    button('a1').focus();
    press('ArrowDown');
    press('ArrowDown');
    expect(panel.scrollTop).toBeGreaterThan(0);
    panel.style.cssText = '';
  });
});

describe('GridFocus, what leaves the DOM', () => {
  it('gives the focus to what takes its place', () => {
    button('a2').focus();
    rowOf('a').remove();
    focus.check();
    expect(focused()).toBe('b1');
    rowOf('b').remove();
    focus.check();
    expect(focused()).toBe('c1');
  });

  it('gives it to the last row, when it was the last', () => {
    button('c3').focus();
    rowOf('c').remove();
    focus.check();
    expect(focused()).toBe('b1');
  });

  it('gives it back to what is moved', () => {
    button('c2').focus();
    rowOf('a').before(rowOf('c'));
    focus.check();
    expect(focused()).toBe('c2');
    rowOf('c').remove();
    focus.check();
    expect(focused()).toBe('a2');
  });

  it('gives it to the button that comes back in the place of a field', () => {
    button('a2').outerHTML = '<input>';
    panel.querySelector('input')!.focus();
    panel.querySelector('input')!.outerHTML = '<button tabindex="-1">new</button>';
    focus.check();
    expect(focused()).toBe('new');
    expect(stops()).toEqual(['new', 'd1']);
  });

  it('only keeps the stop, when the focus is somewhere else', async () => {
    button('a2').focus();
    outside.focus();
    rowOf('a').remove();
    focus.check();
    expect(document.activeElement).toBe(outside);
    expect(stops()).toEqual(['b1', 'd1']);
  });

  it('takes nothing back from the reader who left the panel for nothing', async () => {
    button('a2').focus();
    button('a2').blur();
    await Promise.resolve();
    rowOf('a').remove();
    focus.check();
    expect(document.activeElement).toBe(document.body);
  });

  it('takes it again where it was, when it is asked to', () => {
    expect(focus.take()).toBe(false);
    button('d2').focus();
    outside.focus();
    expect(focus.take()).toBe(true);
    expect(focused()).toBe('d2');
    outside.focus();
    panel.querySelector('#two')!.remove();
    focus.check();
    expect(focus.take()).toBe(false);
    expect(document.activeElement).toBe(outside);
  });

  it('has nothing to give when all the rows are gone', () => {
    button('d1').focus();
    rowOf('d').remove();
    focus.check();
    expect(stops()).toEqual(['a1']);
    expect(document.activeElement).toBe(document.body);
  });
});
