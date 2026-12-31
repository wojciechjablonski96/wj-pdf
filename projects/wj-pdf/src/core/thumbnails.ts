import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { LoaderConfig } from './config';
import { withoutSecrets } from './errors';
import { Thumbnail, type ThumbnailOptions } from './thumbnail';

export type ThumbnailsOptions = Omit<ThumbnailOptions, 'hasFailed' | 'failed'> &
  Pick<LoaderConfig, 'warn'>;

/** The thumbnails that the app keeps in elements of its own. They last through the documents. */
export class Thumbnails {
  private readonly all = new Set<Thumbnail>();
  /** The pages, from 0, that cannot be drawn: each could take all of its time limit again. */
  private readonly failures = new WeakMap<PDFDocumentProxy, Set<number>>();
  private readonly options: ThumbnailOptions;

  constructor({ warn, ...options }: ThumbnailsOptions) {
    this.options = {
      ...options,
      hasFailed: (document, index) => !!this.failures.get(document)?.has(index),
      failed: (document, index, cause) => {
        const failures = this.failures.get(document) ?? new Set();
        this.failures.set(document, failures.add(index));
        warn?.(
          `The thumbnail of page ${index + 1} cannot be drawn: ${String(withoutSecrets(cause))}`,
        );
      },
    };
  }

  /** The page is from 0. Returns what takes the drawing away. */
  add(index: number, host: HTMLElement): () => void {
    // On a server there is nothing to draw on.
    const hasBrowser = typeof ResizeObserver !== 'undefined';
    if (!hasBrowser || !Number.isInteger(index) || index < 0) {
      return () => undefined;
    }
    const thumbnail = new Thumbnail(index, host, this.options);
    this.all.add(thumbnail);
    return () => {
      // Once: the host may have another one by now.
      if (this.all.delete(thumbnail)) {
        thumbnail.stop();
      }
    };
  }

  /** The document, the rotation, the layers, the colours or the screen is another. */
  update(): void {
    this.all.forEach((thumbnail) => thumbnail.update());
  }
}
