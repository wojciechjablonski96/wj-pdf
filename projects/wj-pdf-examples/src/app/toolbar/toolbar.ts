import { Component, inject, signal, viewChild } from '@angular/core';
import {
  WjPdfSidePanel,
  WjPdfToolbar,
  WjPdfViewer,
  type WjPdfCommands,
  type WjPdfSidePanelTab,
  type WjPdfSource,
} from '@wojciechjablonski/pdf-viewer-angular';

import { Language } from './language';

@Component({
  selector: 'example-toolbar',
  imports: [WjPdfSidePanel, WjPdfToolbar, WjPdfViewer],
  templateUrl: './toolbar.html',
  styleUrl: './toolbar.css',
  host: {
    '(document:keydown.control.f)': 'find($event)',
    '(document:keydown.meta.f)': 'find($event)',
  },
})
export class Toolbar {
  protected readonly isItalian = inject(Language).isItalian;
  protected readonly src = signal<WjPdfSource>('sample.pdf');
  protected readonly fileName = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly isPanelOpen = signal(false);
  /** Kept here, so the panel opens again on the same tab. */
  protected readonly tab = signal<WjPdfSidePanelTab>('thumbnails');
  protected readonly commands = signal<Required<WjPdfCommands>>({
    sidePanel: true,
    back: true,
    search: true,
    page: true,
    zoom: true,
    rotation: true,
    layout: true,
    pointerTool: true,
    notes: true,
    fullscreen: true,
    present: true,
    print: true,
    download: true,
    properties: true,
    openFile: true,
  });
  protected readonly choices: readonly { command: keyof WjPdfCommands; name: string }[] = [
    { command: 'sidePanel', name: 'Side panel' },
    { command: 'back', name: 'Go back' },
    { command: 'search', name: 'Search' },
    { command: 'page', name: 'Page' },
    { command: 'zoom', name: 'Zoom' },
    { command: 'rotation', name: 'Rotation' },
    { command: 'layout', name: 'Layout' },
    { command: 'pointerTool', name: 'Hand' },
    { command: 'notes', name: 'Notes' },
    { command: 'fullscreen', name: 'Full screen' },
    { command: 'present', name: 'Present' },
    { command: 'print', name: 'Print' },
    { command: 'download', name: 'Download' },
    { command: 'properties', name: 'Properties' },
    { command: 'openFile', name: 'Open a file' },
  ];
  private readonly toolbar = viewChild.required<WjPdfToolbar>('toolbar');
  private last?: File;

  protected toggle(command: keyof WjPdfCommands): void {
    this.commands.update((commands) => ({ ...commands, [command]: !commands[command] }));
  }

  /** Ctrl+F of the browser finds only the pages near the window: here it opens the search bar. */
  protected find(event: Event): void {
    if (this.commands().search) {
      event.preventDefault();
      this.toolbar().openSearch();
    }
  }

  /** The reader chose a file. It stays in the browser. */
  protected async open(file: File): Promise<void> {
    this.last = file;
    // The file may be gone, or not be readable.
    const buffer = await file.arrayBuffer().catch(() => null);
    // The reader may have chosen another one meanwhile.
    if (this.last !== file) return;
    this.message.set(buffer ? '' : 'This file could not be read.');
    if (buffer) {
      this.src.set(new Uint8Array(buffer));
      this.fileName.set(file.name);
    }
  }
}
