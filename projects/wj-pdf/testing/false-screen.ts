import { deferred, type Deferred } from './deferred';

/**
 * The whole screen of a browser, for the tests: a real one wants a reader who presses something, and not
 * each browser of the tests has it. `vi.restoreAllMocks()` takes it away.
 */
export class FalseScreen {
  /** From the first element to the one on top. */
  private stack: Element[] = [];
  private gate: Deferred<void> | null = null;
  isRefusing = false;
  /** A promise resolves just before the event in some browsers, and just after it in others. */
  isEventLate = false;
  /** How many are on their way in: until then nothing can leave. */
  private entering = 0;
  /** How many times it was asked for. */
  asked = 0;

  constructor(isAllowed = true) {
    const ask = (element: Element) => this.enter(element);
    const isHeld = (element: Element) => this.stack.includes(element);
    const { matches } = Element.prototype;
    vi.spyOn(document, 'fullscreenEnabled', 'get').mockReturnValue(isAllowed);
    vi.spyOn(document, 'fullscreenElement', 'get').mockImplementation(() => this.top);
    vi.spyOn(document, 'exitFullscreen').mockImplementation(() => this.exit());
    vi.spyOn(Element.prototype, 'requestFullscreen').mockImplementation(function (this: Element) {
      return ask(this);
    });
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ':fullscreen' ? isHeld(this) : matches.call(this, selector);
    });
  }

  get top(): Element | null {
    return this.stack.at(-1) ?? null;
  }

  /** What enters waits, until what this returns is called. */
  hold(): () => void {
    const gate = deferred<void>();
    this.gate = gate;
    return () => gate.resolve();
  }

  /** Something of the app enters, over what is there. */
  show(element: Element): void {
    this.change([...this.stack.filter((other) => other !== element), element]);
  }

  /** The one on top leaves. */
  leave(): void {
    this.change(this.stack.slice(0, -1));
  }

  /** The reader presses `Escape`: all of them leave. */
  escape(): void {
    this.change([]);
  }

  /** As in a browser, not before the code that asked has gone on. */
  private async exit(): Promise<void> {
    if (this.entering > 0) {
      throw new TypeError('Document not active');
    }
    await Promise.resolve();
    this.leave();
  }

  private async enter(element: Element): Promise<void> {
    this.asked++;
    if (this.isRefusing) {
      throw new TypeError('Permissions check failed');
    }
    this.entering++;
    await this.gate?.promise;
    this.entering--;
    if (!element.isConnected) {
      throw new TypeError('Element is not connected');
    }
    this.show(element);
  }

  private change(stack: Element[]): void {
    this.stack = stack;
    const tell = () => document.dispatchEvent(new Event('fullscreenchange'));
    if (this.isEventLate) {
      setTimeout(tell);
    } else {
      tell();
    }
  }
}
