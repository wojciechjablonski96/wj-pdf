import { Component } from '@angular/core';
import { WjPdfViewer, type WjPdfSearch } from '@wojciechjablonski/pdf-viewer-angular';

/** A search made with `viewer.search` only. */
@Component({
  selector: 'example-search',
  imports: [WjPdfViewer],
  templateUrl: './search.html',
})
export class Search {
  /** Writing the query marks the hits; `next()` goes to one. */
  protected find(search: WjPdfSearch, event: Event): void {
    search.query.set((event.target as HTMLInputElement).value);
    search.next();
  }

  protected found(search: WjPdfSearch): string {
    const count = search.hits().length;
    const current = search.current();
    if (search.status() === 'idle') return '';
    if (current !== null) return `${current + 1} of ${count}, page ${search.hits()[current].page}`;
    if (search.status() === 'searching') return 'Searching';
    if (count > 0) return `${count} found`;
    return search.missing() > 0 ? 'Not found, but some pages could not be searched' : 'Not found';
  }
}
