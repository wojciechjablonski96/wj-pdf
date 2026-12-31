import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from '@angular/core';

import { AttachmentList } from '../core/attachment-list';
import { Icon } from './icon';
import { keepFocus } from './keep-focus';
import { injectTexts } from './texts';
import type { WjPdfViewer } from './viewer';

/**
 * The files that are inside the document, each with a button that downloads it. It is optional: it uses
 * only the public members of the viewer. It takes the height that the app gives.
 */
@Component({
  selector: 'wj-pdf-attachments',
  imports: [Icon],
  templateUrl: './attachments.html',
  styleUrl: '../core/file-panel.css',
  // The styles are shared with the panels of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-file-panel wj-pdf-attachments' },
})
export class WjPdfAttachments {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();

  /** @internal */
  protected readonly texts = injectTexts();
  /** `null` while it is not known. @internal */
  protected readonly attachments = computed(() => this.viewer().attachments());
  /** @internal */
  protected readonly list = new AttachmentList(this.viewer);
  /** What is said in place of the list. @internal */
  protected readonly line = computed(() =>
    this.attachments()?.length === 0 ? this.texts().noAttachments : '',
  );

  constructor() {
    keepFocus(this.attachments);
  }
}
