import { expect, type Page } from '@playwright/test';

import type { HostInputs, HostState } from './host-api';

export const MIXED = '/fixtures/mixed.pdf';
export const SMALL = '/fixtures/small.pdf';
export const ENCRYPTED = '/fixtures/encrypted.pdf';

/** The page of the document that is at the top edge of the window. */
export interface TopPage {
  readonly width: number;
  readonly height: number;
  /** How much of its height is above the edge, from 0 to 1. */
  readonly position: number;
  /** Whether its drawing has something dark. */
  readonly hasInk: boolean;
}

/** The app of a framework, open in a browser. It knows the names of `viewer.css`, which all share. */
export class ViewerPage {
  /** Errors of the console and of the page. */
  readonly problems: string[] = [];

  constructor(readonly page: Page) {
    page.on('console', (message) => {
      if (message.type() === 'error') this.problems.push(message.text());
    });
    page.on('pageerror', (error) => this.problems.push(error.message));
  }

  async start(renderWorker = true) {
    const response = await this.page.goto(`/?renderWorker=${renderWorker}`);
    await this.page.waitForFunction(() => 'host' in window);
    return response;
  }

  open(inputs: HostInputs): Promise<void> {
    return this.page.evaluate((given) => window.host.open(given), inputs);
  }

  /** Opens a document, and waits until it can be read. */
  async read(inputs: HostInputs): Promise<void> {
    await this.open(inputs);
    await expect.poll(async () => (await this.get()).status).toBe('ready');
  }

  set(inputs: HostInputs): Promise<void> {
    return this.page.evaluate((given) => window.host.set(given), inputs);
  }

  get(): Promise<HostState> {
    return this.page.evaluate(() => window.host.get());
  }

  goTo(page: number, position?: number): Promise<void> {
    return this.page.evaluate(([to, part]) => window.host.goTo(to, part), [
      page,
      position,
    ] as const);
  }

  submit(password: string): Promise<void> {
    return this.page.evaluate((given) => window.host.submit(given), password);
  }

  close(): Promise<void> {
    return this.page.evaluate(() => window.host.close());
  }

  /** The values of an output, in order. */
  async told(name: string): Promise<unknown[]> {
    return (await this.get()).outputs.filter((output) => output.name === name).map((o) => o.value);
  }

  /** How many pages are in the document of the browser, and how many of them the reader sees. */
  mounted(): Promise<{ all: number; visible: number }> {
    return this.page.evaluate(() => {
      const pages = [...document.querySelectorAll('.wj-pdf-page')];
      const edges = document.querySelector('.wj-pdf-scroller')?.getBoundingClientRect();
      const visible = pages.filter((page) => {
        const { top, bottom } = page.getBoundingClientRect();
        return edges && bottom > edges.top && top < edges.bottom;
      });
      return { all: pages.length, visible: visible.length };
    });
  }

  top(): Promise<TopPage | null> {
    return this.page.evaluate(() => {
      const edge = document.querySelector('.wj-pdf-scroller')?.getBoundingClientRect().top ?? 0;
      for (const page of document.querySelectorAll('.wj-pdf-page')) {
        const { top, bottom, width, height } = page.getBoundingClientRect();
        // WebKit cuts the scroll to a whole pixel: a page can begin up to 1 px below the edge.
        if (top > edge + 1.5 || bottom <= edge + 1.5) continue;
        const canvas = page.querySelector('canvas');
        const copy = new OffscreenCanvas(canvas?.width || 1, canvas?.height || 1);
        const context = copy.getContext('2d');
        if (canvas?.width) context?.drawImage(canvas, 0, 0);
        const { data } = context?.getImageData(0, 0, copy.width, copy.height) ?? { data: [] };
        // Dark and opaque: an empty canvas is transparent.
        const hasInk = data.some((red, i) => i % 4 === 0 && red < 100 && data[i + 3] > 200);
        return { width, height, position: (edge - top) / height, hasInk };
      }
      return null;
    });
  }
}
