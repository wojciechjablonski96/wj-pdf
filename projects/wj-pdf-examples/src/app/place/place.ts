import { Component, effect, signal, viewChild } from '@angular/core';
import { WjPdfToolbar, WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

import { keepPlace, readPlace } from './saved-place';

/** One for each document, so that each has its place. */
const KEY = 'wj-pdf-example:sample.pdf';

@Component({
  selector: 'example-place',
  imports: [WjPdfToolbar, WjPdfViewer],
  templateUrl: './place.html',
})
export class Place {
  private readonly saved = readPlace(KEY);
  private readonly viewer = viewChild.required(WjPdfViewer);

  protected readonly zoom = signal(this.saved.zoom);
  protected readonly rotation = signal(this.saved.rotation);

  constructor() {
    effect(() => {
      const place = this.viewer().place();
      // There is none until the document is open.
      if (place) {
        keepPlace(KEY, { ...place, zoom: this.zoom(), rotation: this.rotation() });
      }
    });
  }

  protected goBackThere(): void {
    this.viewer().goTo(this.saved.page, this.saved.position);
  }
}
