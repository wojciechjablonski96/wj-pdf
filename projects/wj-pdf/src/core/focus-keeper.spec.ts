import { FocusKeeper } from './focus-keeper';

let scroller: HTMLElement;
let hosts: Map<HTMLElement, number>;
let keeper: FocusKeeper;
let app: HTMLElement;

beforeEach(() => {
  scroller = document.body.appendChild(document.createElement('div'));
  scroller.tabIndex = 0;
  app = document.body.appendChild(document.createElement('button'));
  hosts = new Map();
  keeper = new FocusKeeper(scroller, hosts);
});

afterEach(() => {
  keeper.destroy();
  scroller.remove();
  app.remove();
});

/** A page with a link in it. */
function addPage(index: number): { host: HTMLElement; link: HTMLElement } {
  const host = scroller.appendChild(document.createElement('div'));
  const link = host.appendChild(document.createElement('a'));
  link.setAttribute('href', '#');
  hosts.set(host, index);
  return { host, link };
}

function removePage(host: HTMLElement): void {
  host.remove();
  hosts.delete(host);
}

describe('FocusKeeper', () => {
  it('gives the focus to a page that is there at once, and to one that comes later', () => {
    const { host, link } = addPage(0);
    link.focus();
    keeper.give(0);
    expect(document.activeElement).toBe(host);

    link.focus();
    keeper.give(7);
    keeper.check();
    expect(document.activeElement).toBe(link);
    const later = addPage(7);
    keeper.check();
    expect(document.activeElement).toBe(later.host);
    // Once only.
    link.focus();
    keeper.check();
    expect(document.activeElement).toBe(link);
  });

  it('gives it also when the link has left with its page', () => {
    const { host, link } = addPage(0);
    link.focus();
    keeper.give(7);
    removePage(host);
    const later = addPage(7);
    keeper.check();
    expect(document.activeElement).toBe(later.host);
  });

  it('keeps the page for later when the scroller has the focus meanwhile', () => {
    const { host, link } = addPage(0);
    link.focus();
    keeper.give(7);
    removePage(host);
    keeper.check();
    expect(document.activeElement).toBe(scroller);
    const later = addPage(7);
    keeper.check();
    expect(document.activeElement).toBe(later.host);
  });

  it('leaves the focus where the reader has put it, for good', () => {
    const { link } = addPage(0);
    link.focus();
    keeper.give(7);
    app.focus();
    addPage(7);
    keeper.check();
    expect(document.activeElement).toBe(app);
    app.blur();
    keeper.check();
    expect(document.activeElement).toBe(document.body);
  });

  it('forgets the page when the reader takes the focus away from the link', async () => {
    const { link } = addPage(0);
    link.focus();
    keeper.give(1);
    // As a click on a text of the app.
    link.blur();
    await Promise.resolve();
    addPage(1);
    keeper.check();
    expect(document.activeElement).toBe(document.body);
  });

  it('forgets the page when the reader goes somewhere else', () => {
    const { link } = addPage(0);
    link.focus();
    keeper.give(7);
    keeper.forget();
    addPage(7);
    keeper.check();
    expect(document.activeElement).toBe(link);
  });

  it('leaves a tabindex on a page only while it has the focus', async () => {
    const first = addPage(0);
    const second = addPage(1);
    keeper.give(0);
    expect(first.host.getAttribute('tabindex')).toBe('-1');
    // The reader is in another window: the browser says it, and the focus stays.
    first.host.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await Promise.resolve();
    expect(first.host.getAttribute('tabindex')).toBe('-1');

    keeper.give(1);
    expect(document.activeElement).toBe(second.host);
    expect(first.host.hasAttribute('tabindex')).toBe(false);
    second.link.focus();
    await Promise.resolve();
    expect(second.host.hasAttribute('tabindex')).toBe(false);

    keeper.give(0);
    keeper.destroy();
    expect(first.host.hasAttribute('tabindex')).toBe(false);
  });

  it('gives the scroller a tabindex only when it has none, and only while it has the focus', async () => {
    scroller.removeAttribute('tabindex');
    const { host, link } = addPage(0);
    link.focus();
    removePage(host);
    keeper.check();
    expect(document.activeElement).toBe(scroller);
    expect(scroller.getAttribute('tabindex')).toBe('-1');
    app.focus();
    await Promise.resolve();
    expect(scroller.hasAttribute('tabindex')).toBe(false);
  });

  it('knows whether the focus is in a page, also when what had it has just left', () => {
    const { host, link } = addPage(0);
    expect(keeper.isInPage()).toBe(false);
    link.focus();
    expect(keeper.isInPage()).toBe(true);
    link.remove();
    expect(keeper.isInPage()).toBe(true);
    keeper.check();
    expect(document.activeElement).toBe(scroller);
    expect(keeper.isInPage()).toBe(false);
    host.remove();
  });

  it('gives the focus to the scroller when a page leaves with it', () => {
    const { host } = addPage(0);
    keeper.give(0);
    removePage(host);
    keeper.check();
    expect(document.activeElement).toBe(scroller);
    expect(scroller.getAttribute('tabindex')).toBe('0');
  });
});
