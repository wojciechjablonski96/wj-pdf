import { Component, signal } from '@angular/core';
import {
  WjPdfToolbar,
  WjPdfViewer,
  type WjPdfPageColors,
} from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'example-look',
  imports: [WjPdfToolbar, WjPdfViewer],
  templateUrl: './look.html',
  styleUrl: './look.css',
})
export class Look {
  protected readonly look = signal('default');
  protected readonly scheme = signal('');
  protected readonly pageColors = signal<WjPdfPageColors | null>(null);
  protected readonly looks = [
    { value: 'default', name: 'As it comes' },
    { value: 'forest', name: 'Forest' },
    { value: 'flat', name: 'Flat' },
  ];
  protected readonly schemes = [
    { value: '', name: 'As the app' },
    { value: 'light', name: 'Light' },
    { value: 'dark', name: 'Dark' },
  ];
  protected readonly pages: readonly { colors: WjPdfPageColors | null; name: string }[] = [
    { colors: null, name: 'As the file' },
    { colors: { background: '#101828', foreground: '#e0d0b0' }, name: 'Night' },
    { colors: { background: '#f4ecd8', foreground: '#433422' }, name: 'Sepia' },
  ];
}
