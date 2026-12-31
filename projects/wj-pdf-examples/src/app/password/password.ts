import { Component, signal } from '@angular/core';
import { WjPdfViewer, type WjPdfPasswordRequest } from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'example-password',
  imports: [WjPdfViewer],
  templateUrl: './password.html',
  styleUrl: './password.css',
})
export class Password {
  /** What the viewer asks, until the document opens. */
  protected readonly request = signal<WjPdfPasswordRequest | null>(null);
  protected readonly message = signal('');

  /** The viewer needs a password. After a wrong one it asks again. */
  protected ask(request: WjPdfPasswordRequest): void {
    this.request.set(request);
    this.message.set(request.reason === 'wrong' ? 'This is not the password.' : '');
  }

  protected fail(): void {
    this.request.set(null);
    this.message.set('The document could not be opened.');
  }

  protected submit(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    // Empty until the answer, so that a screen reader says a second wrong password too.
    this.message.set('');
    this.request()?.submit(field.value);
    field.select();
  }
}
