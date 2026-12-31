import { Component, signal } from '@angular/core';
import {
  WjPdfViewer,
  type WjPdfScroll,
  type WjPdfSpread,
  type WjPdfZoom,
} from '@wojciechjablonski/pdf-viewer-angular';

/** The layout is of the app here: it goes with a zoom that suits it. */
@Component({
  selector: 'example-layout',
  imports: [WjPdfViewer],
  templateUrl: './layout.html',
})
export class Layout {
  protected readonly scroll = signal<WjPdfScroll>('vertical');
  protected readonly spread = signal<WjPdfSpread>('even');
  protected readonly zoom = signal<WjPdfZoom>('page-fit');

  protected showPages(spread: WjPdfSpread): void {
    this.scroll.set('vertical');
    this.spread.set(spread);
    this.zoom.set('page-fit');
  }

  protected showOne(): void {
    this.scroll.set('page');
    this.zoom.set('page-fit');
  }

  protected showRow(): void {
    this.scroll.set('horizontal');
    this.zoom.set('page-fit');
  }

  protected showGrid(): void {
    this.scroll.set('wrapped');
    this.zoom.set(0.25);
  }
}
