import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { emptyPages, layeredPage } from '../../testing/raw-pdf';
import type { WjPdfSource } from '../core/loader';
import { WjPdfFileLayers } from './file-layers';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

const COLORS = ['Red', 'Green', 'Blue'].map((name) => ({ name }));

@Component({
  imports: [WjPdfFileLayers, WjPdfViewer],
  template: `
    <wj-pdf-file-layers [viewer]="viewer" />
    <wj-pdf-viewer #viewer style="block-size: 500px" [src]="src()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(null);
  readonly viewer = viewChild.required(WjPdfViewer);
}

async function opened(src: WjPdfSource) {
  TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const panel = root.querySelector<HTMLElement>('wj-pdf-file-layers')!;
  const before = panel.textContent;
  app.src.set(src);
  await fixture.whenStable();
  await vi.waitFor(() => expect(app.viewer().fileLayers()).not.toBeNull(), { timeout: 20_000 });
  await fixture.whenStable();
  const boxes = () => Array.from(panel.querySelectorAll('input'));
  return {
    app,
    fixture,
    panel,
    before,
    boxes,
    checked: () => boxes().map((box) => box.checked),
    names: () => boxes().map((box) => box.labels![0].textContent.trim()),
  };
}

describe('WjPdfFileLayers', () => {
  it('has a box for each layer, under the titles of the file', async () => {
    const { panel, before, names, checked } = await opened(
      layeredPage([...COLORS, { isHidden: true }], { order: '[(Colours) 5 0 R 6 0 R]' }),
    );
    expect(before).toBe('');
    expect(names()).toEqual(['Red', 'Green', 'Blue', '–']);
    expect(checked()).toEqual([true, true, true, false]);
    const lists = Array.from(panel.querySelectorAll('ul'));
    expect(lists.map((list) => list.ariaLabel)).toEqual([
      'Layers of the document',
      'Colours',
      null,
    ]);
    expect(lists[1].querySelectorAll('input').length).toBe(2);
    // The others are after a line.
    expect(getComputedStyle(lists[2].parentElement!).borderBlockStartStyle).toBe('solid');
  });

  it('shows and hides a layer, and keeps the focus', async () => {
    const { app, fixture, boxes, checked } = await opened(
      layeredPage(COLORS, { groups: '[5 0 R 6 0 R]' }),
    );
    boxes()[1].focus();
    boxes()[1].click();
    await fixture.whenStable();
    boxes()[1].click();
    await fixture.whenStable();

    // Showing it hid the first.
    expect(checked()).toEqual([false, true, true]);
    expect(app.viewer().fileLayers()).toMatchObject([
      { visible: false },
      { visible: true },
      { visible: true },
    ]);
    expect(document.activeElement).toBe(boxes()[1]);

    app.viewer().resetFileLayers();
    await fixture.whenStable();
    expect(checked()).toEqual([true, true, true]);
  });

  it('says that there is none, and keeps the focus when the list goes away', async () => {
    const { app, fixture, panel, boxes } = await opened(layeredPage(COLORS));
    boxes()[0].focus();

    app.src.set(emptyPages([[100, 100]]));

    await vi.waitFor(() => expect(panel.textContent).toContain('This document has no layers'), {
      timeout: 20_000,
    });
    await fixture.whenStable();
    expect(boxes()).toEqual([]);
    expect(document.activeElement).toBe(panel);
  });
});
