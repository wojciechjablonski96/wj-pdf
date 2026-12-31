import { computed, signal, untracked, type Signal } from './signals';

/**
 * Shows an element on the whole screen: the one that the app chose, so that the toolbar stays with the pages,
 * or the viewer, for the presentation. Not every browser can: the one of an iPhone does it for videos only.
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
    return target !== null && isShown(target);
  });

  constructor(private readonly target: Signal<HTMLElement | null>) {}

  /** Asks the browser what it allows, and follows it. Returns what stops it. */
  attach(changed?: () => void): () => void {
    const follow = () => {
      this.read();
      changed?.();
    };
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

  /**
   * Enters, also over another element that is there. Resolves to whether it is there. It asks the browser at
   * once: a moment later, the browser no longer knows that the reader pressed something.
   */
  async enter(): Promise<boolean> {
    const target = this.target();
    if (!target || !this.isPossible()) {
      return false;
    }
    try {
      await target.requestFullscreen();
    } catch {
      return false;
    }
    // The event may still be on its way.
    this.read();
    return isShown(target);
  }

  /** Goes back to the element that was there before, if any. */
  async leave(): Promise<void> {
    if (this.isOn()) {
      await document.exitFullscreen().catch(() => undefined);
      this.read();
    }
  }

  /** Whether it is there, also under another element. */
  isHeld(): boolean {
    return !!this.target()?.matches(':fullscreen');
  }

  private read(): void {
    this.changes.set(untracked(this.changes) + 1);
  }
}

function isShown(element: HTMLElement): boolean {
  return rootOf(element).fullscreenElement === element;
}

/** The document does not say which element is it, when it is inside a shadow root. */
function rootOf(element: HTMLElement): DocumentOrShadowRoot {
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root : document;
}
