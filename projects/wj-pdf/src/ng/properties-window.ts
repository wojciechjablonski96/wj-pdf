import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  model,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { SmallWindow } from '../core/small-window';
import type { WjPdfTexts } from '../core/texts';
import { Icon } from './icon';
import { WjPdfProperties } from './properties';
import type { WjPdfViewer } from './viewer';

/** For the names of the elements, in a page with more than one toolbar. */
let windows = 0;

/** The properties of the document, over the page. It does not stop the rest. */
@Component({
  selector: 'wj-pdf-properties-window',
  imports: [Icon, WjPdfProperties],
  templateUrl: './properties-window.html',
  styleUrls: ['../core/small-window.css', '../core/properties-window.css'],
  // The styles are shared with the windows of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  host: { '(keydown.escape)': 'escape($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertiesWindow {
  readonly viewer = input.required<WjPdfViewer>();
  readonly texts = input.required<WjPdfTexts>();
  readonly open = model.required<boolean>();

  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  private readonly closeButton = viewChild.required<ElementRef<HTMLElement>>('close');

  protected readonly id = `wj-pdf-properties-window-${++windows}`;

  constructor() {
    let shown: SmallWindow | null = null;
    // After the drawing, so that what takes the focus is there.
    afterRenderEffect({
      write: () => {
        shown ??= new SmallWindow(this.dialog().nativeElement);
        if (this.open()) {
          shown.open(this.closeButton().nativeElement);
        } else {
          shown.close();
        }
      },
    });
    inject(DestroyRef).onDestroy(() => shown?.close());
  }

  protected escape(event: Event): void {
    // Or it would also close the dialog that the toolbar may be in.
    event.preventDefault();
    event.stopPropagation();
    this.open.set(false);
  }
}
