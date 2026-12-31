import { BUTTONS_CLASS, keepTab } from './keep-tab';

describe('keepTab', () => {
  let before: HTMLButtonElement;
  let viewer: HTMLElement;
  let first: HTMLButtonElement;
  let scroller: HTMLElement;
  let after: HTMLButtonElement;
  let isOn: boolean;
  let stop: () => void;

  beforeEach(() => {
    [before, first, after] = [0, 1, 2].map(() => document.createElement('button'));
    viewer = document.createElement('div');
    const holder = viewer.appendChild(document.createElement('div'));
    holder.className = BUTTONS_CLASS;
    holder.append(first);
    scroller = viewer.appendChild(document.createElement('div'));
    scroller.tabIndex = 0;
    document.body.append(before, viewer, after);
    isOn = true;
    stop = keepTab(viewer, scroller, () => isOn);
  });

  afterEach(() => {
    stop();
    [before, viewer, after].forEach((element) => element.remove());
  });

  /** The browser does not move the focus for a key that a script has made: the test does. */
  function press(from: HTMLElement, key: string, shiftKey: boolean, to: HTMLElement): void {
    from.focus();
    from.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
    to.focus();
  }

  it('goes round, both ways', () => {
    press(scroller, 'Tab', false, after);
    expect(document.activeElement).toBe(first);
    press(first, 'Tab', true, before);
    expect(document.activeElement).toBe(scroller);
  });

  it('leaves the moves inside the viewer alone', () => {
    press(first, 'Tab', false, scroller);
    expect(document.activeElement).toBe(scroller);
  });

  it('goes to the pages when there are no buttons', () => {
    first.remove();
    press(scroller, 'Tab', false, after);
    expect(document.activeElement).toBe(scroller);
  });

  it('does nothing out of the presentation, or when it has stopped', () => {
    isOn = false;
    press(scroller, 'Tab', false, after);
    expect(document.activeElement).toBe(after);
    isOn = true;
    stop();
    press(scroller, 'Tab', false, after);
    expect(document.activeElement).toBe(after);
  });

  it('lets the app take the focus', () => {
    press(scroller, 'Tab', false, first);
    press(first, 'Enter', false, after);
    expect(document.activeElement).toBe(after);
  });

  it('lets the app take it also when the last key was Tab', async () => {
    press(scroller, 'Tab', false, first);
    await new Promise((resolve) => setTimeout(resolve, 20));
    after.focus();
    expect(document.activeElement).toBe(after);
  });
});
