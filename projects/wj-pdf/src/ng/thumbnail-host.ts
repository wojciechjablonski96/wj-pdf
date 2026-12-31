import { Directive, effect, ElementRef, inject, input, untracked } from '@angular/core';

import type { WjPdfViewer } from './viewer';

/** Keeps the drawing of a page in its element, for as long as it is wanted. */
@Directive({ selector: '[wjPdfThumbnail]' })
export class ThumbnailHost {
  /** From 1. */
  readonly wjPdfThumbnail = input.required<number>();
  readonly viewer = input.required<WjPdfViewer>();
  /** A row that is far from the window is there for the keyboard only. */
  readonly isWanted = input.required<boolean>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const [viewer, page] = [this.viewer(), this.wjPdfThumbnail()];
      if (this.isWanted()) {
        onCleanup(untracked(() => viewer.drawThumbnail(page, element)));
      }
    });
  }
}
