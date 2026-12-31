import { FullScreen } from './full-screen';
import { signal } from './signals';

describe('FullScreen', () => {
  let element: HTMLElement;
  let holder: HTMLElement;
  /** What is on the whole screen, as a browser tells it: in a shadow root, only the root knows. */
  let shown: Element | null;
  let stop: () => void;

  function browser(isAllowed: boolean | undefined): void {
    vi.spyOn(document, 'fullscreenEnabled', 'get').mockReturnValue(isAllowed as boolean);
    vi.spyOn(document, 'fullscreenElement', 'get').mockImplementation(() =>
      shown?.getRootNode() === document ? shown : null,
    );
    vi.spyOn(document, 'exitFullscreen').mockImplementation(async () => show(null));
  }

  function show(next: Element | null): void {
    shown = next;
    document.dispatchEvent(new Event('fullscreenchange'));
  }

  function followed(target: HTMLElement | null = element) {
    const chosen = signal(target);
    const fullScreen = new FullScreen(chosen);
    stop = fullScreen.attach();
    return { chosen, fullScreen };
  }

  beforeEach(() => {
    shown = null;
    stop = () => undefined;
    holder = document.createElement('div');
    element = document.createElement('div');
    element.requestFullscreen = vi.fn(async () => show(element));
    holder.append(element);
    document.body.append(holder);
  });

  afterEach(() => {
    stop();
    holder.remove();
    vi.restoreAllMocks();
  });

  it('enters and leaves, and follows the browser', () => {
    browser(true);
    const { fullScreen } = followed();
    expect([fullScreen.isPossible(), fullScreen.isOn()]).toEqual([true, false]);
    expect(fullScreen.toggle()).toBe(true);
    expect(fullScreen.isOn()).toBe(true);
    expect(fullScreen.toggle()).toBe(true);
    expect(fullScreen.isOn()).toBe(false);
    // The reader leaves with Esc.
    show(element);
    show(null);
    expect(fullScreen.isOn()).toBe(false);
    // It is something else of the app.
    show(holder);
    expect(fullScreen.isOn()).toBe(false);
  });

  it('knows its element also in a shadow root', () => {
    browser(true);
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    holder.append(root.host);
    root.append(element);
    Object.defineProperty(root, 'fullscreenElement', { get: () => shown });
    const { fullScreen } = followed();
    fullScreen.toggle();
    expect(document.fullscreenElement).toBeNull();
    expect(fullScreen.isOn()).toBe(true);
  });

  it('is not possible without an element, which may come later', () => {
    browser(true);
    const { chosen, fullScreen } = followed(null);
    expect([fullScreen.isPossible(), fullScreen.isOn(), fullScreen.toggle()]).toEqual([
      false,
      false,
      false,
    ]);
    chosen.set(element);
    expect(fullScreen.isPossible()).toBe(true);
  });

  it.each([false, undefined])('is not possible when the browser says %s', (isAllowed) => {
    browser(isAllowed);
    const { fullScreen } = followed();
    expect([fullScreen.isPossible(), fullScreen.toggle()]).toEqual([false, false]);
    expect(element.requestFullscreen).not.toHaveBeenCalled();
  });

  it('changes nothing when the browser refuses', async () => {
    browser(true);
    element.requestFullscreen = vi.fn(() => Promise.reject(new TypeError('Permissions check')));
    const { fullScreen } = followed();
    expect(fullScreen.toggle()).toBe(true);
    // An unhandled rejection would fail the run.
    await new Promise((resolve) => setTimeout(resolve));
    expect(fullScreen.isOn()).toBe(false);
  });

  it('says whether it has entered, and enters only where it can', async () => {
    browser(true);
    const { chosen, fullScreen } = followed(null);
    await expect(fullScreen.enter()).resolves.toBe(false);
    chosen.set(element);
    await expect(fullScreen.enter()).resolves.toBe(true);
    await fullScreen.leave();
    expect(fullScreen.isOn()).toBe(false);
    element.requestFullscreen = vi.fn(() => Promise.reject(new TypeError('Permissions check')));
    await expect(fullScreen.enter()).resolves.toBe(false);
  });

  it('leaves only for its own element, whatever the browser answers', async () => {
    browser(true);
    const { fullScreen } = followed();
    show(holder);
    await fullScreen.leave();
    expect(document.exitFullscreen).not.toHaveBeenCalled();
    show(element);
    vi.spyOn(document, 'exitFullscreen').mockRejectedValue(new TypeError('Document not active'));
    await expect(fullScreen.leave()).resolves.toBeUndefined();
    expect(fullScreen.isOn()).toBe(true);
  });

  it('no longer follows the browser when it is stopped', () => {
    browser(true);
    const { fullScreen } = followed();
    expect(fullScreen.isOn()).toBe(false);
    stop();
    show(element);
    expect(fullScreen.isOn()).toBe(false);
  });
});
