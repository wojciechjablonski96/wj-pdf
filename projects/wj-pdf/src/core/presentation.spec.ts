import { frames } from '../../testing/engine-host';
import { FalseScreen } from '../../testing/false-screen';
import { Presentation } from './presentation';

let screen: FalseScreen;
let button: HTMLButtonElement;
let viewer: HTMLElement;
let pages: HTMLElement;
let isReady: boolean;
let detach: () => void;
const told: string[] = [];

/** The viewer has its pages in it, and a button of the app is outside. */
function started(isAllowed = true): Presentation {
  screen = new FalseScreen(isAllowed);
  const presentation = new Presentation({
    isReady: () => isReady,
    asked: () => told.push('asked'),
    ended: () => told.push('ended'),
    takeFocus: () => pages.focus(),
  });
  detach = presentation.attach(viewer);
  return presentation;
}

beforeEach(() => {
  told.length = 0;
  isReady = true;
  detach = () => undefined;
  button = document.createElement('button');
  viewer = document.createElement('div');
  pages = document.createElement('div');
  pages.tabIndex = 0;
  viewer.append(pages);
  document.body.append(button, viewer);
});

afterEach(() => {
  detach();
  button.remove();
  viewer.remove();
  vi.restoreAllMocks();
});

describe('Presentation', () => {
  it('puts the viewer on the whole screen, and takes it away', async () => {
    const presentation = started();
    expect([presentation.isPossible(), presentation.on()]).toEqual([true, false]);
    await expect(presentation.start()).resolves.toBe(true);
    expect([presentation.on(), screen.top]).toEqual([true, viewer]);
    presentation.stop();
    expect(presentation.on()).toBe(false);
    await frames(2);
    expect(screen.top).toBeNull();
    expect(told).toEqual(['asked', 'ended']);
  });

  it('is one, also when it is asked for again', async () => {
    const presentation = started();
    const first = presentation.start();
    expect(presentation.start()).toBe(first);
    await first;
    await expect(presentation.start()).resolves.toBe(true);
    expect([screen.asked, told]).toEqual([1, ['asked']]);
  });

  it('asks the browser at once, while the press of the reader still counts', () => {
    const presentation = started();
    void presentation.start();
    expect(screen.asked).toBe(1);
  });

  it('does not begin without a document, a viewer in the page, or a browser that can', async () => {
    const presentation = started();
    isReady = false;
    await expect(presentation.start()).resolves.toBe(false);
    isReady = true;
    detach();
    await expect(presentation.start()).resolves.toBe(false);
    vi.restoreAllMocks();
    await expect(started(false).start()).resolves.toBe(false);
    expect([screen.asked, told]).toEqual([0, []]);
  });

  it('changes nothing when the browser refuses, and can be asked for again', async () => {
    const presentation = started();
    screen.isRefusing = true;
    button.focus();
    await expect(presentation.start()).resolves.toBe(false);
    expect([presentation.on(), document.activeElement]).toEqual([false, button]);
    expect(told).toEqual(['asked']);
    screen.isRefusing = false;
    await expect(presentation.start()).resolves.toBe(true);
  });

  it('leaves the whole screen when it was stopped before the browser entered', async () => {
    const presentation = started();
    const enter = screen.hold();
    const start = presentation.start();
    presentation.stop();
    enter();
    await expect(start).resolves.toBe(false);
    await frames(2);
    expect([presentation.on(), screen.top]).toEqual([false, null]);
    expect(told).toEqual(['asked']);
  });

  it('leaves it also when the second time the browser refuses', async () => {
    const presentation = started();
    const enter = screen.hold();
    const first = presentation.start();
    presentation.stop();
    screen.isRefusing = true;
    const second = presentation.start();
    await expect(second).resolves.toBe(false);
    enter();
    await expect(first).resolves.toBe(false);
    await frames(2);
    expect([presentation.on(), screen.top]).toEqual([false, null]);
  });

  it.each([false, true])('begins again while it is leaving (late events: %s)', async (isLate) => {
    const presentation = started();
    screen.isEventLate = isLate;
    await presentation.start();
    presentation.stop();
    await expect(presentation.start()).resolves.toBe(true);
    await frames(2);
    expect([presentation.on(), screen.top]).toEqual([true, viewer]);
    presentation.stop();
    await frames(2);
    expect([presentation.on(), screen.top]).toEqual([false, null]);
  });

  it('can be asked for again after that, before the browser has entered', async () => {
    const presentation = started();
    const enter = screen.hold();
    const first = presentation.start();
    presentation.stop();
    const second = presentation.start();
    enter();
    await expect(Promise.all([first, second])).resolves.toEqual([false, true]);
    expect([presentation.on(), screen.top]).toEqual([true, viewer]);
  });

  it('ends with the viewer, also when that is on its way', async () => {
    const presentation = started();
    const enter = screen.hold();
    const start = presentation.start();
    detach();
    enter();
    await expect(start).resolves.toBe(false);
    await frames(2);
    expect([presentation.on(), screen.top]).toEqual([false, null]);
  });

  it('ends when the reader leaves the whole screen', async () => {
    const presentation = started();
    await presentation.start();
    screen.escape();
    expect(presentation.on()).toBe(false);
    expect(told).toEqual(['asked', 'ended']);
    presentation.stop();
    expect(told).toHaveLength(2);
  });

  it('ends when something else comes over it, and does not begin again after that', async () => {
    const presentation = started();
    await presentation.start();
    screen.show(button);
    expect(presentation.on()).toBe(false);
    expect(screen.top).toBe(button);
    screen.leave();
    expect(presentation.on()).toBe(false);
    // The viewer was there only for it.
    await frames(2);
    expect(screen.top).toBeNull();
  });

  it.each([false, true])(
    'begins again from what came over it (late events: %s)',
    async (isLate) => {
      const presentation = started();
      screen.isEventLate = isLate;
      await presentation.start();
      screen.show(button);
      await frames(2);
      expect(presentation.on()).toBe(false);
      await expect(presentation.start()).resolves.toBe(true);
      await frames(2);
      expect([presentation.on(), screen.top]).toEqual([true, viewer]);
      presentation.stop();
      await frames(2);
      expect(screen.top).toBe(button);
    },
  );

  it('does not take the viewer from the app after the browser has refused', async () => {
    const presentation = started();
    screen.show(viewer);
    screen.show(button);
    screen.isRefusing = true;
    await expect(presentation.start()).resolves.toBe(false);
    screen.leave();
    await frames(2);
    expect(screen.top).toBe(viewer);
  });

  it('leaves the viewer on the whole screen when the app had put it there', async () => {
    const presentation = started();
    screen.show(viewer);
    await expect(presentation.start()).resolves.toBe(true);
    expect(screen.asked).toBe(0);
    presentation.stop();
    await frames(2);
    expect([presentation.on(), screen.top]).toEqual([false, viewer]);
  });

  it('goes back to what the app had on the whole screen, and Escape leaves all', async () => {
    const presentation = started();
    screen.show(document.body);
    await presentation.start();
    expect(screen.top).toBe(viewer);
    presentation.stop();
    presentation.stop();
    await frames(2);
    expect(screen.top).toBe(document.body);
    await presentation.start();
    screen.escape();
    expect([presentation.on(), screen.top]).toEqual([false, null]);
  });
});

describe('The focus of the presentation', () => {
  it('gives the focus to the pages, and then back to what had it', async () => {
    const presentation = started();
    button.focus();
    await presentation.start();
    expect(document.activeElement).toBe(pages);
    presentation.stop();
    expect(document.activeElement).toBe(button);
  });

  it('gives it back in a shadow root too', async () => {
    const presentation = started();
    const root = button.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    const inside = root.appendChild(document.createElement('input'));
    inside.focus();
    await presentation.start();
    expect(root.activeElement).toBeNull();
    presentation.stop();
    expect(root.activeElement).toBe(inside);
  });

  it('leaves it in the pages when what had it is gone, or when nothing had it', async () => {
    const presentation = started();
    button.focus();
    await presentation.start();
    button.remove();
    presentation.stop();
    expect(document.activeElement).toBe(pages);
    pages.blur();
    await presentation.start();
    presentation.stop();
    expect(document.activeElement).toBe(pages);
  });

  it('does not take it from where the reader has put it', async () => {
    const presentation = started();
    await presentation.start();
    button.focus();
    presentation.stop();
    expect(document.activeElement).toBe(button);
  });
});
