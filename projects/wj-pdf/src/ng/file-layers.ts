import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from '@angular/core';

import type { WjPdfFileLayer } from '../core/file-layers';
import { keepFocus } from './keep-focus';
import { injectTexts } from './texts';
import type { WjPdfViewer } from './viewer';

/**
 * The layers of the file, each with a box that shows it or hides it. Those of the notes are in
 * `<wj-pdf-notes>`. It is optional: it uses only the public members of the viewer. It takes the height
 * that the app gives.
 */
@Component({
  selector: 'wj-pdf-file-layers',
  imports: [NgTemplateOutlet],
  templateUrl: './file-layers.html',
  styleUrl: '../core/file-panel.css',
  // The styles are shared with the panels of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-file-panel wj-pdf-file-layers' },
})
export class WjPdfFileLayers {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();

  /** @internal */
  protected readonly texts = injectTexts();
  /** `null` while they are not known. @internal */
  protected readonly entries = computed(() => this.viewer().fileLayers());
  /** What is said in place of the list. @internal */
  protected readonly line = computed(() =>
    this.entries()?.length === 0 ? this.texts().noFileLayers : '',
  );

  constructor() {
    keepFocus(this.entries);
  }

  /** @internal */
  protected show({ id }: WjPdfFileLayer, { target }: Event): void {
    this.viewer().setFileLayer(id, (target as HTMLInputElement).checked);
  }
}
