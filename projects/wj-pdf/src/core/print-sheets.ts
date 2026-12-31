import type { Size } from './layout';

const CONTAINER = 'wj-pdf-print';
const SHEET = 'wj-pdf-print-sheet';

/**
 * The app is out of the paper, and each sheet begins at the top of one. The sheets are beside the body
 * and not in it: a word or a `::before` of the body would take a paper of its own.
 */
const RULES = `
@media screen { .${CONTAINER} { display: none } }
@media print {
  html {
    display: block !important; position: static !important; overflow: visible !important;
    width: auto !important; height: auto !important; min-height: 0 !important; max-height: none !important;
    margin: 0 !important; padding: 0 !important; border: 0 !important;
    transform: none !important; zoom: 1 !important; background: none !important;
  }
  html::before, html::after, html > :not(.${CONTAINER}) { display: none !important }
  .${SHEET} { overflow: hidden; max-width: 100%; break-after: page; break-inside: avoid }
  .${SHEET}:last-child { break-after: auto }
  .${SHEET} img { display: block; width: 100%; height: 100% }
}`;

/** A page ready for the paper: its size in CSS pixels, and its picture. */
export interface Sheet extends Size {
  readonly picture: Blob;
}

/** Takes away those in the document. There is one paper for the whole app, whichever viewer prints. */
let removeLast: () => void = () => undefined;

/**
 * The sheets of one print. They come in the document only for the window of the browser, and nothing
 * sure tells when that has read them: `afterprint` may come before. So they stay until the reader does
 * something in the page, or something else is printed.
 */
export class Sheets {
  private readonly container = document.createElement('div');
  /** The name of the paper of each size. */
  private readonly papers = new Map<string, string>();
  /** Of the pictures that are here. */
  private readonly addresses: string[] = [];
  private readonly rules = new CSSStyleSheet();
  private readonly listening = new AbortController();
  private hasBegun = false;
  private hasEnded = false;
  private isDisposed = false;

  constructor() {
    this.container.className = CONTAINER;
  }

  /** Settles when the picture is here. It fails when a policy forbids it. */
  add({ width, height, picture }: Sheet): Promise<void> {
    const address = URL.createObjectURL(picture);
    const image = document.createElement('img');
    image.alt = '';
    const sheet = document.createElement('div');
    sheet.className = `${SHEET} ${this.paperOf({ width, height })}`;
    sheet.append(image);
    this.container.append(sheet);
    return new Promise((resolve, reject) => {
      image.onload = () => {
        this.loaded(address);
        resolve();
      };
      image.onerror = () => {
        this.loaded(address);
        reject(new Error('A page could not be shown: `img-src` must allow `blob:`.'));
      };
      image.src = address;
    });
  }

  /** The address stays as long as the sheets: a browser may read it again for the paper. */
  private loaded(address: string): void {
    if (this.isDisposed) {
      URL.revokeObjectURL(address);
    } else {
      this.addresses.push(address);
    }
  }

  /**
   * Opens the window of the browser, which in some of them returns only when it is closed. `closed` is
   * the end of the document.
   */
  print(closed: AbortSignal): void {
    removeLast();
    removeLast = () => this.dispose();
    this.rules.replaceSync([RULES, ...this.papers.values()].join('\n'));
    document.adoptedStyleSheets.push(this.rules);
    document.documentElement.append(this.container);
    this.listen(closed);
    try {
      window.print();
    } catch (cause) {
      this.dispose();
      throw cause;
    }
  }

  /** The address of a picture on its way is given back when it is here: without it, a browser complains. */
  dispose(): void {
    this.isDisposed = true;
    this.listening.abort();
    this.container.replaceChildren();
    this.container.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== this.rules);
    this.addresses.splice(0).forEach((address) => URL.revokeObjectURL(address));
  }

  /** A window that is reading the sheets still needs them. */
  private release(): void {
    if (this.isOver()) {
      this.dispose();
    }
  }

  /** Also when the window never opened: nothing tells it. */
  private isOver(): boolean {
    return this.hasEnded || !this.hasBegun;
  }

  private listen(closed: AbortSignal): void {
    const options = { signal: this.listening.signal, capture: true };
    const release = () => this.release();
    const begin = () => {
      // After the end it is another print, and not of these.
      if (this.hasEnded) {
        this.dispose();
      }
      this.hasBegun = true;
    };
    closed.addEventListener('abort', release, options);
    window.addEventListener('beforeprint', begin, options);
    window.addEventListener('afterprint', () => (this.hasEnded = true), options);
    window.addEventListener('pointerdown', release, options);
    window.addEventListener('keydown', release, options);
    window.addEventListener('wheel', release, { ...options, passive: true });
  }

  private paperOf({ width, height }: Size): string {
    const size = `${width.toFixed(2)}px ${height.toFixed(2)}px`;
    const name = `wj-pdf-paper-${[...this.papers.keys(), size].indexOf(size)}`;
    this.papers.set(
      size,
      `@page ${name} { size: ${size}; margin: 0 }
@media print { .${name} { page: ${name}; width: ${width.toFixed(2)}px; aspect-ratio: ${width} / ${height} } }`,
    );
    return name;
  }
}
