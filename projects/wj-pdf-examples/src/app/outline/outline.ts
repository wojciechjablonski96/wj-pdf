import { Component, signal } from '@angular/core';
import {
  WjPdfOutline,
  WjPdfViewer,
  type WjPdfOutlineEntry,
} from '@wojciechjablonski/pdf-viewer-angular';

/** The outline beside the document, and what the app can do with it. */
@Component({
  selector: 'example-outline',
  imports: [WjPdfOutline, WjPdfViewer],
  templateUrl: './outline.html',
  styleUrl: './outline.css',
})
export class Outline {
  /** `null` is what the file asks for. */
  protected readonly openEntries = signal<ReadonlySet<WjPdfOutlineEntry> | null>(null);

  protected openAll(entries: readonly WjPdfOutlineEntry[]): void {
    const all = new Set(entries);
    // What is added to a set while it is read is read too.
    for (const entry of all) for (const child of entry.children) all.add(child);
    this.openEntries.set(all);
  }

  protected closeAll(): void {
    this.openEntries.set(new Set());
  }
}
