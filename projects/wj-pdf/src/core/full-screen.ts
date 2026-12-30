import { computed, signal, untracked, type Signal } from './signals';

/**
 * Shows an element of the app on the whole screen: the app chooses it, so that the toolbar stays with
 * the pages. Not every browser can: the one of an iPhone does it for videos only.
 */
export class FullScreen {
  private readonly isAllowed = signal(false);
  /** The browser has no signal: this one changes each time that something enters or leaves. */
  private readonly changes = signal(0);

  /** There is an element, and the browser and the page allow it. */
  readonly isPossible = computed(() => this.isAllowed() && this.target() !== null);
  readonly isOn = computed(() => {
    this.changes();
    const target = this.target();
    return target !== null && rootOf(target).fullscreenElement === target;
  });

  constructor(private readonly target: Signal<HTMLElement | null>) {}

  /** Asks the browser what it allows, and follows it. Returns what stops it. */
  attach(): () => void {
    const follow = () => this.changes.set(untracked(this.changes) + 1);
    this.isAllowed.set(document.fullscreenEnabled === true);
    document.addEventListener('fullscreenchange', follow);
    return () => document.removeEventListener('fullscreenchange', follow);
  }

  /** Enters or leaves. The browser may refuse, and then nothing changes. */
  toggle(): boolean {
    const target = this.target();
    if (!target || !this.isPossible()) {
      return false;
    }
    const change = this.isOn() ? document.exitFullscreen() : target.requestFullscreen();
    change.catch(() => undefined);
    return true;
  }
}

/** The document does not say which element is it, when it is inside a shadow root. */
function rootOf(element: HTMLElement): DocumentOrShadowRoot {
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root : document;
}
