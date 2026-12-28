import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Shows a PDF document. Empty until step 7 of the plan (#7). */
@Component({
  selector: 'wj-pdf-viewer',
  templateUrl: './viewer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WjPdfViewer {}
