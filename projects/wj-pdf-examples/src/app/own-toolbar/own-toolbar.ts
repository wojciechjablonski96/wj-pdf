import { PercentPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import {
  WjPdfViewer,
  type WjPdfRotation,
  type WjPdfZoom,
} from '@wojciechjablonski/pdf-viewer-angular';

/** Buttons made with the public members of the viewer only. */
@Component({
  selector: 'example-own-toolbar',
  imports: [PercentPipe, WjPdfViewer],
  templateUrl: './own-toolbar.html',
})
export class OwnToolbar {
  protected readonly page = signal(1);
  protected readonly zoom = signal<WjPdfZoom>('page-width');
  protected readonly rotation = signal<WjPdfRotation>(0);
  protected readonly message = signal('');

  /**
   * The buttons at the ends have `aria-disabled`, not `disabled`: the browser would take the focus away
   * from who has just pressed them with the keyboard.
   */
  protected go(page: number, pageCount: number): void {
    if (page >= 1 && page <= pageCount) this.page.set(page);
  }

  protected turn(): void {
    this.rotation.update((rotation) => ((rotation + 90) % 360) as WjPdfRotation);
  }

  protected async download(viewer: WjPdfViewer): Promise<void> {
    if (viewer.downloading()) return;
    this.message.set('');
    try {
      await viewer.download('Numbers and shapes.pdf');
    } catch {
      this.message.set('The file could not be downloaded.');
    }
  }
}
