import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { detailedPages, emptyPages } from '../../testing/raw-pdf';
import type { WjPdfCommands } from '../core/commands';
import type { WjPdfSource } from '../core/loader';
import { WjPdfProperties } from './properties';
import { provideWjPdf } from './provide';
import { WjPdfThumbnails } from './thumbnails';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

@Component({
  imports: [WjPdfProperties, WjPdfThumbnails, WjPdfToolbar, WjPdfViewer],
  template: `
    @if (hasToolbar()) {
      <wj-pdf-toolbar [commands]="commands()" [viewer]="viewer" [(propertiesOpen)]="isOpen" />
    }
    <wj-pdf-viewer #viewer [src]="src()" />
    @if (hasMore()) {
      <wj-pdf-properties [viewer]="viewer" />
      <wj-pdf-thumbnails [viewer]="viewer" />
    }
  `,
  styles: `
    :host {
      display: block;
      width: 1000px;
    }
    wj-pdf-viewer,
    wj-pdf-thumbnails {
      height: 500px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(detailedPages());
  readonly commands = signal<WjPdfCommands | null>(null);
  readonly hasToolbar = signal(true);
  readonly hasMore = signal(false);
  readonly isOpen = signal(false);
  readonly viewer = viewChild.required(WjPdfViewer);
}

async function opened(prepare?: (app: App) => void) {
  TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  const viewer = app.viewer();
  if (app.src()) {
    await vi.waitFor(() => expect(viewer.fileSignatures()).not.toBeNull(), { timeout: 20_000 });
    await fixture.whenStable();
  }
  const root = fixture.nativeElement as HTMLElement;
  const dialog = () => root.querySelector<HTMLElement>('.wj-pdf-properties-window:popover-open');
  const entry = () =>
    Array.from(root.querySelectorAll<HTMLElement>('.wj-pdf-toolbar-entry')).find(
      (each) => each.textContent.trim() === 'Document properties',
    );
  const menuButton = root.querySelector<HTMLElement>('[aria-label="More commands"]');
  const press = async (element: HTMLElement) => {
    element.click();
    await fixture.whenStable();
  };
  return { app, fixture, root, viewer, dialog, entry, menuButton, press };
}

describe('WjPdfViewer, what the file says of itself', () => {
  it('is read after the first page, and forgotten with the document', async () => {
    const { app, fixture, viewer } = await opened((it) => it.hasToolbar.set(false));
    expect(viewer.properties()).toMatchObject({ title: 'A small file', hasSignatures: true });
    expect(viewer.properties()!.created).toEqual(new Date(Date.UTC(2024, 0, 31, 12)));
    expect(viewer.pageLabels()).toEqual(['i', 'ii', 'A-1', 'A-1']);
    expect(viewer.fileSignatures()).toEqual([]);
    app.src.set(null);
    await fixture.whenStable();
    expect([viewer.properties(), viewer.pageLabels(), viewer.fileSignatures()]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('has its signatures', async () => {
    const { viewer } = await opened((it) => it.src.set(detailedPages(true)));
    expect(viewer.fileSignatures()).toEqual([
      expect.objectContaining({ name: 'Jane', reason: 'I agree', changedAfter: false }),
    ]);
  });

  it('gives a name to the pages and to the thumbnails', async () => {
    const { root } = await opened((it) => it.hasMore.set(true));
    const [page, , named] = root.querySelectorAll('.wj-pdf-thumbnails-row');
    expect(root.querySelector('.wj-pdf-page')!.ariaLabel).toBe('Page i, 1 of 4');
    expect(page.ariaLabel).toBe('Page i, 1 of 4');
    expect(named.textContent.trim()).toBe('A-1');
    expect(named.querySelector<HTMLElement>('.wj-pdf-thumbnails-name')!.title).toBe('A-1');
  });
});

describe('WjPdfToolbar, the names of the pages', () => {
  it('are in the field, with the number after it', async () => {
    const { root, viewer, fixture } = await opened();
    const field = root.querySelector<HTMLInputElement>('[aria-label="Page"]')!;
    const count = root.querySelector('.wj-pdf-toolbar-count')!;
    expect([field.value, count.textContent]).toEqual(['i', '(1 of 4)']);
    // A keyboard with only digits could not write them.
    expect(field.hasAttribute('inputmode')).toBe(false);
    field.value = 'a-1';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => expect(viewer.page()).toBe(3));
    await fixture.whenStable();
    expect([field.value, count.textContent]).toEqual(['A-1', '(3 of 4)']);
  });
});

describe('WjPdfToolbar, the properties', () => {
  it('open from the menu, and close with their button', async () => {
    const { app, root, dialog, entry, menuButton, press } = await opened();
    expect(root.querySelector('.wj-pdf-properties-window')).toBeNull();
    await press(menuButton!);
    await press(entry()!);
    expect(app.isOpen()).toBe(true);
    expect(root.querySelector('.wj-pdf-toolbar-menu:popover-open')).toBeNull();
    expect(dialog()!.textContent).toContain('A small file');
    expect(dialog()!.textContent).toContain('The file has a place for a signature');
    expect(document.activeElement?.ariaLabel).toBe('Close');
    await press(document.activeElement as HTMLElement);
    expect(dialog()).toBeNull();
    expect(app.isOpen()).toBe(false);
    expect(document.activeElement).toBe(menuButton);
  });

  it('close with Escape, which goes no further', async () => {
    const { app, root, dialog, fixture } = await opened((it) => it.isOpen.set(true));
    const heard = vi.fn();
    root.addEventListener('keydown', heard);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    dialog()!.querySelector('button')!.dispatchEvent(escape);
    await fixture.whenStable();
    expect([dialog(), app.isOpen()]).toEqual([null, false]);
    expect(escape.defaultPrevented).toBe(true);
    expect(heard).not.toHaveBeenCalled();
  });

  it('are opened and closed by the app, also without the command', async () => {
    const { app, dialog, entry, menuButton, fixture } = await opened((it) => {
      it.commands.set({ properties: false });
      it.isOpen.set(true);
    });
    expect(entry()).toBeUndefined();
    expect(menuButton).not.toBeNull();
    expect(dialog()).not.toBeNull();
    app.isOpen.set(false);
    await fixture.whenStable();
    expect(dialog()).toBeNull();
    app.isOpen.set(true);
    await fixture.whenStable();
    app.hasToolbar.set(false);
    await fixture.whenStable();
    expect(dialog()).toBeNull();
  });

  it('are off without a document', async () => {
    const { app, entry, press } = await opened((it) => it.src.set(null));
    expect(entry()!.ariaDisabled).toBe('true');
    await press(entry()!);
    expect(app.isOpen()).toBe(false);
  });
});

describe('WjPdfProperties', () => {
  it('shows a signature after the words that nobody checked it', async () => {
    const { app, root, fixture, viewer } = await opened((it) => {
      it.src.set(detailedPages(true));
      it.hasMore.set(true);
    });
    const list = root.querySelector('wj-pdf-properties')!;
    const text = list.querySelector('.wj-pdf-properties-signatures')!.textContent;
    expect(text.indexOf('Not verified by this viewer')).toBeGreaterThan(-1);
    expect(text.indexOf('Jane')).toBeGreaterThan(text.indexOf('Not verified by this viewer'));
    app.src.set(emptyPages([[595, 842]]));
    await vi.waitFor(() => expect(viewer.properties()?.title).toBeNull(), { timeout: 20_000 });
    await fixture.whenStable();
    expect(list.querySelector('.wj-pdf-properties-signatures')).toBeNull();
    expect(list.textContent).toContain('210 × 297 mm (A4)');
  });
});
