import type { LoaderConfig } from '../src/core/config';
import { Engine, type EngineEvents, type EngineInputs } from '../src/core/engine';
import type { WjPdfPasswordRequest } from '../src/core/loader';
import { computed } from '../src/core/signals';
import { resolveViewerTexts } from '../src/core/texts';
import type { Watch } from '../src/core/watch';

/** Runs `act` if what it reads has changed. Returns whether it did. */
type Check = () => boolean;

/** A page in the DOM, and what stops its drawing. */
interface Host {
  readonly element: HTMLElement;
  readonly stop: () => void;
}

/** More than any chain of changes that ends. */
const MAX_ROUNDS = 50;

/**
 * What a component does with an engine, without a framework. The test decides when the watches run
 * and when the DOM is written: a framework does each at its own pace.
 */
export class EngineHost {
  /** The element of the component, around the scroller. */
  readonly viewer = document.createElement('div');
  readonly scroller = document.createElement('div');
  readonly content = document.createElement('div');
  readonly engine: Engine;
  /** The events, in the order in which they came. */
  readonly events: [name: keyof EngineEvents, value: unknown][] = [];
  readonly requests: WjPdfPasswordRequest[] = [];
  /** How many times an `act` ran. */
  acts = 0;
  /** What the app does at each page announced. */
  onPage: (page: number) => void = () => undefined;
  /** What the app does at each zoom announced. */
  onZoom: (zoom: number) => void = () => undefined;

  private inputs: EngineInputs = {
    src: null,
    password: null,
    page: 1,
    zoom: 1,
    scroll: 'vertical',
    spread: 'none',
    rotation: 0,
    wheelZoom: true,
    textLinks: false,
    pointerTool: 'text',
    pageColors: null,
    linkToPage: (page) => `Page ${page}`,
    noteLayer: () => 'Notes',
    noteKind: (kind) => kind,
    noteTexts: resolveViewerTexts,
    printOptions: () => [],
  };
  private readonly checks = new Set<Check>();
  private readonly hosts = new Map<number, Host>();
  private rendered: { readonly height: number; readonly pages: unknown } | null = null;
  private detach: () => void = () => undefined;

  constructor(assets = '/wj-test/pdfjs/', warn?: LoaderConfig['warn']) {
    this.engine = new Engine({ assets, warn }, this.watch, {
      pageChanged: (page) => {
        this.events.push(['pageChanged', page]);
        this.onPage(page);
      },
      zoomChanged: (zoom) => {
        this.events.push(['zoomChanged', zoom]);
        this.onZoom(zoom);
      },
      loaded: (event) => this.events.push(['loaded', event]),
      failed: (error) => this.events.push(['failed', error]),
      passwordRequired: (request) => {
        this.events.push(['passwordRequired', request.reason]);
        this.requests.push(request);
      },
      pageFailed: (event) => this.events.push(['pageFailed', event]),
      printed: (event) => this.events.push(['printed', event]),
    });
    this.scroller.className = 'wj-pdf-scroller';
    this.scroller.tabIndex = 0;
    this.content.className = 'wj-pdf-content';
    this.scroller.append(this.content);
    this.resize(1000, 700);
  }

  get watch(): Watch {
    return (read, act) => {
      const value = computed(read);
      let last: { readonly value: unknown } | null = null;
      const check = () => {
        const now = value();
        if (last && Object.is(last.value, now)) {
          return false;
        }
        last = { value: now };
        this.acts++;
        act(now);
        return true;
      };
      this.checks.add(check);
      return () => this.checks.delete(check);
    };
  }

  get watchCount(): number {
    return this.checks.size;
  }

  /** What one of the events told, from the first to the last. */
  told(name: keyof EngineEvents): unknown[] {
    return this.events.filter(([event]) => event === name).map(([, value]) => value);
  }

  /** The host of a page, from 1. */
  host(page: number): HTMLElement | undefined {
    return this.hosts.get(page - 1)?.element;
  }

  resize(width: number, height: number): void {
    this.scroller.style.width = `${width}px`;
    this.scroller.style.height = `${height}px`;
  }

  /** The app changes some inputs. */
  give(inputs: Partial<EngineInputs>): void {
    this.inputs = { ...this.inputs, ...inputs };
    this.engine.update(this.inputs);
  }

  mount(): void {
    this.viewer.append(this.scroller);
    document.body.append(this.viewer);
    this.detach = this.engine.attach(this.scroller, this.viewer);
    this.sync();
  }

  /** The component goes away, with its pages. */
  unmount(): void {
    this.detach();
    this.detach = () => undefined;
    this.removeHosts(new Set());
    this.rendered = null;
    this.viewer.remove();
  }

  /** Runs the watches until nothing changes. */
  flush(): void {
    this.repeat(() => {
      let isChanged = false;
      for (const check of [...this.checks]) {
        // One that was stopped by another is no longer in the set.
        isChanged = (this.checks.has(check) && check()) || isChanged;
      }
      return isChanged;
    });
  }

  /** Writes the DOM, if there is something new. Returns whether there was. */
  render(): boolean {
    const height = this.engine.contentHeight();
    const pages = this.engine.pages();
    if (this.rendered?.height === height && this.rendered.pages === pages) {
      return false;
    }
    this.rendered = { height, pages };
    this.scroller.classList.toggle('wj-pdf-side-by-side', this.engine.isSideBySide());
    this.viewer.classList.toggle('wj-pdf-presenting', this.engine.presenting());
    this.scroller.classList.toggle('wj-pdf-one-band', this.engine.isOneBand());
    this.scroller.classList.toggle('wj-pdf-row', this.engine.isRow());
    this.content.className = `wj-pdf-content wj-pdf-turned-${this.engine.rotation()}`;
    this.content.style.height = `${height}px`;
    const width = this.engine.contentWidth();
    this.content.style.width = width === null ? '' : `${width}px`;
    this.content.style.setProperty('--wj-pdf-zoom', String(this.engine.effectiveZoom()));
    this.removeHosts(new Set(pages.map(({ index }) => index)));
    for (const page of pages) {
      const { style, classList } = this.hosts.get(page.index)?.element ?? this.addHost(page.index);
      classList.toggle('wj-pdf-beside', page.isBeside);
      style.top = page.top;
      style.left = page.left ?? '';
      style.margin = page.margin ?? '';
      style.width = `${page.width}px`;
      style.height = `${page.height}px`;
    }
    this.engine.keepPlace();
    return true;
  }

  /** The watches and the DOM, until nothing changes. */
  sync(): void {
    this.repeat(() => {
      this.flush();
      return this.render();
    });
  }

  /** Lives as a component does, until the check passes. */
  async until(check: () => void): Promise<void> {
    const attempt = () => {
      this.sync();
      check();
    };
    await vi.waitFor(attempt, { timeout: 20_000, interval: 10 });
  }

  private repeat(isChanged: () => boolean): void {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if (!isChanged()) {
        return;
      }
    }
    throw new Error('The changes never end.');
  }

  private addHost(index: number): HTMLElement {
    const element = document.createElement('div');
    element.className = 'wj-pdf-page';
    // In order, as a framework does: a selection goes from a page to the next.
    const later = [...this.hosts.keys()].filter((other) => other > index);
    this.content.insertBefore(element, this.hosts.get(Math.min(...later))?.element ?? null);
    this.hosts.set(index, { element, stop: this.engine.paint(index, element) });
    return element;
  }

  private removeHosts(kept: ReadonlySet<number>): void {
    for (const [index, { element, stop }] of [...this.hosts]) {
      if (!kept.has(index)) {
        stop();
        element.remove();
        this.hosts.delete(index);
      }
    }
  }
}

/** The styles of the viewer. Returns what takes them away. */
export async function addStyles(root: Node = document.head): Promise<() => void> {
  const style = document.createElement('style');
  const styles = await (await fetch('/wj-test/viewer.css')).text();
  // As Angular does.
  style.textContent = styles.replaceAll('--global--', '--');
  root.appendChild(style);
  return () => style.remove();
}

/** Time for the browser to send its events. */
export async function frames(count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await new Promise(requestAnimationFrame);
  }
}
