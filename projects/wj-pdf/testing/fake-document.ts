import type { PDFDocumentProxy } from 'pdfjs-dist';

import { deferred } from './deferred';

/** A document made only of text. The test decides which pages arrive, and when. */
export class FakeDocument {
  /** The pages asked for, from 0, in order. */
  readonly asked: number[] = [];
  /** Pages, from 0, that wait for `release`. */
  readonly held = new Set<number>();
  /** Pages, from 0, that cannot be read. */
  readonly broken = new Set<number>();
  private readonly gate = new Map<number, ReturnType<typeof deferred<void>>>();

  readonly proxy: PDFDocumentProxy;

  constructor(private readonly pages: readonly string[]) {
    this.proxy = {
      numPages: pages.length,
      getPage: (page: number) => this.getPage(page - 1),
    } as unknown as PDFDocumentProxy;
  }

  release(index: number): void {
    this.held.delete(index);
    this.gate.get(index)?.resolve();
  }

  private async getPage(index: number): Promise<unknown> {
    this.asked.push(index);
    if (this.held.has(index)) {
      const gate = deferred<void>();
      this.gate.set(index, gate);
      await gate.promise;
    }
    if (this.broken.has(index)) {
      throw new Error('No such page.');
    }
    return { streamTextContent: () => streamOf(this.pages[index]) };
  }
}

/** Each line is a piece, as pdf.js gives them. */
function streamOf(text: string): ReadableStream {
  const lines = text.split('\n');
  const items = lines.map((str, i) => ({ str, hasEOL: i < lines.length - 1 }));
  return new ReadableStream({
    start: (controller) => {
      controller.enqueue({ items: [{ type: 'beginMarkedContent' }, ...items] });
      controller.close();
    },
  });
}
