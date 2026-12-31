import { Component, signal } from '@angular/core';
import { WjPdfThumbnails, WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

/** The thumbnails beside the document, in the size that the reader wants. */
@Component({
  selector: 'example-thumbnails',
  imports: [WjPdfThumbnails, WjPdfViewer],
  templateUrl: './thumbnails.html',
  styleUrl: './thumbnails.css',
})
export class Thumbnails {
  /** In pixels. */
  protected readonly width = signal(110);
}
