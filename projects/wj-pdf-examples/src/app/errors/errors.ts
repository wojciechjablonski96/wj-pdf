import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import {
  WjPdfViewer,
  type WjPdfError,
  type WjPdfErrorKind,
} from '@wojciechjablonski/pdf-viewer-angular';

const MESSAGES: Record<WjPdfErrorKind, string> = {
  network: 'The document did not arrive. Look at the connection, and try again.',
  invalid: 'This file is not a PDF, or it is damaged.',
  version: 'The files of pdf.js are not of the version that the app needs. Load the page again.',
  // Only an attachment fails with it: a document asks for its password with `(passwordRequired)`.
  password: 'This attachment needs a password.',
  unknown: 'The document could not be opened.',
};

@Component({
  selector: 'example-errors',
  imports: [WjPdfViewer],
  templateUrl: './errors.html',
})
export class Errors {
  /** The document that the reader chose. */
  protected readonly chosen = signal('missing.pdf');
  protected readonly src = signal<string | null>(this.chosen());
  protected readonly message = signal('');

  private readonly injector = inject(Injector);

  protected failed({ kind, httpStatus }: WjPdfError): void {
    this.message.set(httpStatus === 404 ? 'There is no such document.' : MESSAGES[kind]);
  }

  /**
   * Opens a document, also the one that is open or that failed. The same address again would change
   * nothing: the viewer closes the document first, and opens it when Angular has seen that.
   */
  protected open(src: string): void {
    this.chosen.set(src);
    this.message.set('');
    this.src.set(null);
    afterNextRender(() => this.src.set(this.chosen()), { injector: this.injector });
  }
}
