import { Component, computed, inject, resource } from '@angular/core';
import { WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

import { Reports } from './reports';

@Component({
  selector: 'example-bytes',
  imports: [WjPdfViewer],
  templateUrl: './bytes.html',
})
export class Bytes {
  private readonly reports = inject(Reports);
  private readonly report = resource({ loader: () => this.reports.read('sample.pdf') });

  /** `null` until the bytes are here, and when they do not come. */
  protected readonly src = computed(() => (this.report.hasValue() ? this.report.value() : null));
  protected readonly message = computed(() => {
    if (this.report.error()) return 'The document could not be read.';
    const bytes = this.src();
    return bytes
      ? `The app has read ${bytes.length.toLocaleString('en')} bytes.`
      : 'Reading the document…';
  });
}
