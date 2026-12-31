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
  /** In rem: it grows with the letters of the reader. */
  protected readonly width = signal(7);
}
