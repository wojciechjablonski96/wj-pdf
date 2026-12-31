import { frames } from '../../testing/engine-host';
import { FRAME_CLASS, followTab } from './tab-order';

let scroller: HTMLElement;
let hosts: Map<HTMLElement, number>;
let stop: () => void;

beforeEach(() => {
  scroller = document.body.appendChild(document.createElement('div'));
  scroller.tabIndex = 0;
  Object.assign(scroller.style, { height: '300px', overflow: 'auto' });
  hosts = new Map();
  stop = followTab(scroller, hosts);
});

afterEach(() => {
  stop();
  scroller.remove();
});

/** Pages of 400 pixels, with a link of 20 at the top and one at the bottom. */
function addPages(count: number): void {
  for (let index = 0; index < count; index++) {
    const host = scroller.appendChild(document.createElement('div'));
    Object.assign(host.style, { height: '400px', position: 'relative' });
    host.innerHTML = `<div class="wj-pdf-links">
        <a href="#" style="position: absolute; top: 0; height: 20px">${index} up</a>
        <a href="#" style="position: absolute; bottom: 0; height: 20px">${index} down</a>
      </div>`;
    hosts.set(host, index);
  }
}

const links = () => [...scroller.querySelectorAll('a')];
const skipped = () =>
  links()
    .filter((link) => link.tabIndex === -1)
    .map((link) => link.textContent);

function press(target: Element, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe('followTab, with the pages in a row', () => {
  it('skips the links on the left of the window and above it, but not those of the pages after', () => {
    stop();
    stop = followTab(scroller, hosts, () => true);
    addPages(4);
    Object.assign(scroller.style, { display: 'flex', width: '500px' });
    [...hosts.keys()].forEach((host) => Object.assign(host.style, { flex: '0 0 400px' }));
    scroller.scrollTo({ left: 410, top: 50, behavior: 'instant' });
    scroller.focus();
    press(scroller);
    // The first link of the second page is cut by the left edge, but it is above the window.
    expect(skipped()).toEqual(['0 up', '0 down', '1 up', '2 up']);
  });
});

describe('followTab', () => {
  it('skips the links above the window, and never stops the browser', () => {
    addPages(3);
    scroller.scrollTop = 410;
    scroller.focus();
    // The first of the second page is cut by the edge: the reader sees a part of it.
    expect(press(scroller).defaultPrevented).toBe(false);
    expect(skipped()).toEqual(['0 up', '0 down']);
  });

  it('begins from the window also when it comes from the selected note', () => {
    addPages(3);
    const frame = [...hosts.keys()][1].appendChild(document.createElement('div'));
    frame.className = FRAME_CLASS;
    frame.tabIndex = -1;
    scroller.scrollTop = 410;
    frame.focus({ preventScroll: true });
    press(frame);
    expect(document.activeElement).toBe(scroller);
    expect(skipped()).toEqual(['0 up', '0 down']);
  });

  it('puts them back when the focus has moved', () => {
    addPages(2);
    scroller.scrollTop = 420;
    scroller.focus();
    press(scroller);
    expect(skipped()).toHaveLength(3);
    links()[3].focus();
    expect(skipped()).toEqual([]);
    expect(links()[0].hasAttribute('tabindex')).toBe(false);
  });

  it('puts them back when the focus does not move, and at the end', async () => {
    addPages(2);
    scroller.scrollTop = 420;
    scroller.focus();
    press(scroller);
    await vi.waitFor(() => expect(skipped()).toEqual([]));

    press(scroller);
    expect(skipped()).toHaveLength(3);
    stop();
    expect(skipped()).toEqual([]);
  });

  it('starts from the scroller when a page has the focus', () => {
    addPages(2);
    const [, host] = [...hosts.keys()];
    host.tabIndex = -1;
    host.focus({ preventScroll: true });
    press(host);
    expect(document.activeElement).toBe(scroller);
    expect(scroller.scrollTop).toBe(0);
    expect(skipped()).toEqual([]);

    scroller.scrollTop = 420;
    host.focus({ preventScroll: true });
    press(host);
    expect(skipped()).toHaveLength(3);
  });

  it.each([
    ['another key', { key: 'ArrowDown' }],
    ['back', { shiftKey: true }],
    ['the next tab of the browser', { ctrlKey: true }],
    ['a key of the system', { metaKey: true }],
  ])('leaves alone %s', async (_, init) => {
    addPages(2);
    scroller.scrollTop = 420;
    scroller.focus();
    press(scroller, init);
    expect(skipped()).toEqual([]);
    await frames(1);
  });

  it('does the same with Alt, which Safari on a Mac wants to reach the links', async () => {
    addPages(2);
    scroller.scrollTop = 420;
    scroller.focus();
    press(scroller, { altKey: true });
    expect(skipped()).toHaveLength(3);
    await vi.waitFor(() => expect(skipped()).toEqual([]));
  });

  it('leaves alone what the app has taken, and a key on a link', () => {
    addPages(2);
    scroller.scrollTop = 420;
    links()[3].focus();
    press(links()[3]);
    expect(skipped()).toEqual([]);

    scroller.focus();
    const prevent = (event: Event) => event.preventDefault();
    scroller.addEventListener('keydown', prevent, { capture: true });
    press(scroller);
    scroller.removeEventListener('keydown', prevent, { capture: true });
    expect(skipped()).toEqual([]);
  });
});
