import { FocusWithin } from './focus-within';

let element: HTMLElement;
let outside: HTMLButtonElement;
let within: FocusWithin;
let stop: () => void;

beforeEach(() => {
  element = document.createElement('div');
  element.tabIndex = 0;
  element.append(document.createElement('button'));
  outside = document.createElement('button');
  document.body.append(element, outside);
  within = new FocusWithin();
  stop = within.follow(element);
});

afterEach(() => {
  stop();
  element.remove();
  outside.remove();
});

describe('FocusWithin', () => {
  it('is on in the element and on it, and off elsewhere', () => {
    expect(within.focused()).toBe(false);
    element.focus();
    expect(within.focused()).toBe(true);
    element.querySelector('button')!.focus();
    expect(within.focused()).toBe(true);
    outside.focus();
    expect(within.focused()).toBe(false);
  });

  it('is off when the reader goes to another window', () => {
    element.focus();
    element.blur();
    expect(within.focused()).toBe(false);
  });

  it('is off, and stays so, when nobody follows any more', () => {
    element.focus();
    stop();
    expect(within.focused()).toBe(false);
    outside.focus();
    element.focus();
    expect(within.focused()).toBe(false);
  });
});
