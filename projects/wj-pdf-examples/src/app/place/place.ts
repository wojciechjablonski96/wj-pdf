import { Component, effect, signal } from '@angular/core';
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

  protected readonly page = signal(this.saved.page);
  protected readonly zoom = signal(this.saved.zoom);
  protected readonly rotation = signal(this.saved.rotation);

  constructor() {
    effect(() =>
      keepPlace(KEY, { page: this.page(), zoom: this.zoom(), rotation: this.rotation() }),
    );
  }
}
