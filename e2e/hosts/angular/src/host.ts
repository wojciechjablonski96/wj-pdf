import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

/** The app that the contract tests open. It uses the package as npm would install it. */
@Component({
  selector: 'host-root',
  imports: [WjPdfViewer],
  templateUrl: './host.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Host {}
