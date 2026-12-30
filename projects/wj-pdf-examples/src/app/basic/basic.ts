import { PercentPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { WjPdfViewer, type WjPdfZoom } from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'example-basic',
  imports: [PercentPipe, WjPdfViewer],
  templateUrl: './basic.html',
})
export class Basic {
  /** They change when the reader scrolls and zooms, and the viewer follows when the app changes them. */
  protected readonly page = signal(1);
  protected readonly zoom = signal<WjPdfZoom>('page-width');
}
