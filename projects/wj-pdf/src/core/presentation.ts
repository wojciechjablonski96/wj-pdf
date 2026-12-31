import { FullScreen } from './full-screen';
import { batch, signal, untracked, type Signal } from './signals';

/** What the presentation needs of the viewer. */
export interface PresentationHost {
  /** Whether there is a document to show. */
  isReady(): boolean;
  /** The reader asks for it: where they are now is where they come back. */
  asked(): void;
  /** It is over: the viewer is already as it was. */
  ended(): void;
  /** Gives the focus to the pages. */
  takeFocus(): void;
}

/**
 * The viewer on the whole screen of the browser, one page after the other. It begins when the browser has
 * shown the viewer, and it ends as soon as the viewer is no longer on top. It leaves the whole screen only
 * when it was the one to ask for it.
 */
export class Presentation {
  private readonly viewer = signal<HTMLElement | null>(null);
  private readonly screen = new FullScreen(this.viewer);
  private readonly isOn = signal(false);
  private isAttached = false;
  /** The one that waits for the browser, and that nobody has stopped. */
  private attempt: Promise<boolean> | null = null;
  /** Whether the viewer is on the whole screen because of us. */
  private isOurs = false;
  /** While the browser takes the viewer away. */
  private leaving: Promise<void> | null = null;
  /** What had the focus before. */
  private focused: Element | null = null;

  readonly on: Signal<boolean> = this.isOn;
  /** Whether the browser has the whole screen for the viewer. */
  readonly isPossible = this.screen.isPossible;

  constructor(private readonly host: PresentationHost) {}

  /** Follows the browser. Returns what ends everything. */
  attach(viewer: HTMLElement): () => void {
    this.viewer.set(viewer);
    this.isAttached = true;
    const stop = this.screen.attach(() => untracked(() => this.changed()));
    return () => {
      this.stop();
      this.isAttached = false;
      stop();
    };
  }

  /** Resolves to whether it is on. It asks the browser at once: see `FullScreen.enter`. */
  start(): Promise<boolean> {
    return untracked(() => {
      if (this.isOn()) {
        return Promise.resolve(true);
      }
      if (this.attempt) {
        return this.attempt;
      }
      if (!this.isAttached || !this.isPossible() || !this.host.isReady()) {
        return Promise.resolve(false);
      }
      this.host.asked();
      if (this.screen.isOn() && !this.leaving) {
        this.begin();
        return Promise.resolve(true);
      }
      const attempt: Promise<boolean> = this.screen
        .enter()
        .then((isShown) => untracked(() => this.entered(isShown, this.attempt === attempt)));
      this.attempt = attempt;
      return attempt;
    });
  }

  /** Ends it at once, also while it is on its way. */
  stop(): void {
    untracked(() => {
      this.attempt = null;
      if (this.isOn()) {
        this.end();
        this.leaveUnused();
      }
    });
  }

  private entered(isShown: boolean, isWanted: boolean): boolean {
    if (isShown) {
      this.isOurs = true;
      this.leaving = null;
    }
    if (isWanted) {
      this.attempt = null;
      if (isShown) {
        this.begin();
      }
    }
    // The browser lets nothing leave while something is on its way in: only now.
    this.leaveUnused();
    return isWanted && isShown;
  }

  /** Something has entered the whole screen, or has left it. */
  private changed(): void {
    if (this.isOn() && !this.screen.isOn()) {
      this.end();
    }
    this.isOurs &&= this.screen.isHeld();
    // What was over the viewer may have left.
    this.leaveUnused();
  }

  private begin(): void {
    this.focused = focusedElement();
    this.isOn.set(true);
    this.host.takeFocus();
  }

  private end(): void {
    batch(() => {
      this.isOn.set(false);
      this.host.ended();
    });
    this.giveFocusBack();
  }

  private giveFocusBack(): void {
    const { focused } = this;
    this.focused = null;
    const active = focusedElement();
    // The reader, or the app, may have put it somewhere else.
    if (active && !this.viewer()?.contains(active)) {
      return;
    }
    if (focused instanceof HTMLElement && focused.isConnected) {
      focused.focus({ preventScroll: true });
    }
    if (!focused || focusedElement() !== focused) {
      this.host.takeFocus();
    }
  }

  /** Takes the viewer away when it is there because of us, and nobody waits for it. */
  private leaveUnused(): void {
    const isUsed = this.isOn() || this.attempt !== null;
    if (isUsed || !this.isOurs || this.leaving || !this.screen.isOn()) {
      return;
    }
    const leaving: Promise<void> = this.screen.leave().then(() => {
      if (this.leaving === leaving) {
        this.leaving = null;
      }
    });
    this.leaving = leaving;
  }
}

/** Also in a shadow root. `null` when nothing has it. */
function focusedElement(): Element | null {
  let { activeElement } = document;
  while (activeElement?.shadowRoot?.activeElement) {
    ({ activeElement } = activeElement.shadowRoot);
  }
  return activeElement === document.body ? null : activeElement;
}
