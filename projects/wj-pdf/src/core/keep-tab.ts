/** Around the buttons of the presentation, before the scroller. */
export const BUTTONS_CLASS = 'wj-pdf-presentation-buttons';

/**
 * `Tab` does not go to the rest of the app while `isOn` says so: on the whole screen nobody sees it.
 * Chromium leaves it out by itself, and this is for a browser that does not. Only the key: the app can
 * still give the focus to a window of its own over the viewer. Returns what stops it.
 */
export function keepTab(
  viewer: HTMLElement,
  scroller: HTMLElement,
  isOn: () => boolean,
): () => void {
  const stop = new AbortController();
  const { signal } = stop;
  /** Which way the last key goes: `null` when it was not `Tab`. */
  let isBack: boolean | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pressed = (event: KeyboardEvent) => {
    isBack = event.key === 'Tab' ? event.shiftKey : null;
    // The browser moves the focus at once: what moves it later is the app.
    clearTimeout(timer);
    timer = setTimeout(() => (isBack = null));
  };
  const moved = (event: Event) => {
    if (isBack === null || !isOn() || event.composedPath().includes(viewer)) {
      return;
    }
    const first = viewer.querySelector<HTMLElement>(`.${BUTTONS_CLASS} > button`);
    (isBack ? scroller : (first ?? scroller)).focus({ preventScroll: true });
  };
  viewer.addEventListener('keydown', pressed, { capture: true, signal });
  // The document does not hear of a move inside a shadow root.
  for (const root of new Set<Node>([document, viewer.getRootNode()])) {
    root.addEventListener('focusin', moved, { signal });
  }
  return () => {
    stop.abort();
    clearTimeout(timer);
  };
}
