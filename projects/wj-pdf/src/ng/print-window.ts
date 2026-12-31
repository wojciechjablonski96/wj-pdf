import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import type { PrintCommands } from '../core/print-commands';
import { SmallWindow } from '../core/small-window';
import type { WjPdfTexts } from '../core/texts';

/** For the names of the elements, in a page with more than one toolbar. */
let windows = 0;

/** How far the print of the toolbar is, and the question when the pages are many. It opens and closes by itself. */
@Component({
  selector: 'wj-pdf-print-window',
  templateUrl: './print-window.html',
  styleUrls: ['../core/small-window.css', '../core/print-window.css'],
  // The styles are shared with the windows of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  host: { '(keydown.escape)': 'escape($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrintWindow {
  readonly rules = input.required<PrintCommands>();
  readonly texts = input.required<WjPdfTexts>();
  readonly format = input.required<(value: number) => string>();
  /** Whether the reader can download the file from the toolbar, which is better for many pages. */
  readonly hasDownload = input.required<boolean>();
  /** The reader wants all those pages. */
  readonly confirmed = output();

  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  private readonly cancelButton = viewChild.required<ElementRef<HTMLElement>>('cancel');

  protected readonly id = `wj-pdf-print-${++windows}`;

  constructor() {
    let shown: SmallWindow | null = null;
    // After the drawing, so that what takes the focus is there.
    afterRenderEffect({
      write: () => {
        shown ??= new SmallWindow(this.dialog().nativeElement);
        if (this.rules().isOpen()) {
          shown.open(this.cancelButton().nativeElement);
        } else {
          shown.close();
        }
      },
    });
    inject(DestroyRef).onDestroy(() => shown?.close());
  }

  protected confirm(): void {
    // The button that was pressed goes away: the focus must not be lost.
    this.cancelButton().nativeElement.focus();
    this.confirmed.emit();
  }

  protected escape(event: Event): void {
    // Or it would also close the dialog that the toolbar may be in.
    event.preventDefault();
    event.stopPropagation();
    this.rules().cancel();
  }
}
