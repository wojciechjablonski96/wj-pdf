import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from '@angular/core';

import { PropertyRows } from '../core/property-rows';
import { injectLocale } from './locale';
import { injectTexts } from './texts';
import type { WjPdfViewer } from './viewer';

/** For the names of the elements, in a page with more than one list. */
let lists = 0;

/**
 * What the file says of itself, and its signatures, **which nobody has checked**. It is optional: it uses
 * only the public members of the viewer, and takes the colours and the letters of the app.
 */
@Component({
  selector: 'wj-pdf-properties',
  templateUrl: './properties.html',
  styleUrl: '../core/properties.css',
  // The styles are shared with the lists of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-properties' },
})
export class WjPdfProperties {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();

  /** @internal */
  protected readonly texts = injectTexts();
  /** @internal */
  protected readonly list = new PropertyRows(this.viewer, this.texts, injectLocale());
  /** @internal */
  protected readonly id = `wj-pdf-properties-${++lists}`;
}
