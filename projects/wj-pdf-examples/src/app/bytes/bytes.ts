import { Component, inject, signal } from '@angular/core';
import { WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

import { Reports } from './reports';

@Component({
  selector: 'example-bytes',
  imports: [WjPdfViewer],
  templateUrl: './bytes.html',
})
export class Bytes {
  protected readonly src = signal<Uint8Array | null>(null);
  protected readonly message = signal('Reading the document…');

  private readonly reports = inject(Reports);

  constructor() {
    void this.read();
  }

  private async read(): Promise<void> {
    try {
      const bytes = await this.reports.read('sample.pdf');
      this.src.set(bytes);
      this.message.set(`The app has read ${bytes.length.toLocaleString('en')} bytes.`);
    } catch {
      this.message.set('The document could not be read.');
    }
  }
}
