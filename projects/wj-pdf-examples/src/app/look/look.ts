import { Component, signal } from '@angular/core';
import { WjPdfToolbar, WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'example-look',
  imports: [WjPdfToolbar, WjPdfViewer],
  templateUrl: './look.html',
  styleUrl: './look.css',
})
export class Look {
  protected readonly look = signal('default');
  protected readonly scheme = signal('');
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
}
