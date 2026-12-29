import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { PdfViewerComponent } from 'ng2-pdf-viewer';

import type { HostApi } from '../../../contract/host-api';

/** The same work as our viewer, done by ng2-pdf-viewer: the width of the window, and the text over the page. */
@Component({
  selector: 'host-root',
  imports: [PdfViewerComponent],
  templateUrl: './host.html',
  styleUrl: './host.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Host implements Pick<HostApi, 'open'> {
  protected readonly src = signal<string | null>(null);
  protected readonly page = signal(1);

  constructor() {
    Object.assign(window, { host: this });
  }

  open({ src }: Parameters<HostApi['open']>[0]): void {
    this.src.set(src ?? null);
  }
}
