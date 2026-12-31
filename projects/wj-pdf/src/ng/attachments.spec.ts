import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { attachedFiles, emptyPages } from '../../testing/raw-pdf';
import type { WjPdfSource } from '../core/loader';
import { WjPdfAttachments } from './attachments';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

const FILES = [
  { key: 'a', name: 'one.txt', description: 'The first', text: 'hello' },
  { key: 'b', name: 'two.txt' },
];

@Component({
  imports: [WjPdfAttachments, WjPdfViewer],
  template: `
    <wj-pdf-attachments [viewer]="viewer" />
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
  const panel = root.querySelector<HTMLElement>('wj-pdf-attachments')!;
  const before = panel.textContent;
  const open = async (next: WjPdfSource) => {
    app.src.set(next);
    await fixture.whenStable();
    await vi.waitFor(() => expect(app.viewer().attachments()).not.toBeNull(), { timeout: 20_000 });
    await fixture.whenStable();
  };
  await open(src);
  const buttons = () => Array.from(panel.querySelectorAll('button'));
  const spoken = () => panel.querySelector('.wj-pdf-file-panel-spoken')!.textContent;
  return { app, fixture, panel, before, open, buttons, spoken };
}

afterEach(() => vi.restoreAllMocks());

describe('WjPdfAttachments', () => {
  it('lists the files, and gives the one that is pressed', async () => {
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue();
    const { before, panel, buttons, spoken } = await opened(attachedFiles(FILES));
    expect(before).toBe('');
    expect(panel.querySelector('ul')!.ariaLabel).toBe('Attachments');
    // Not `innerText`: it is empty until the browser has laid out a row, which it does late.
    const texts = (row: Element) =>
      Array.from(row.querySelectorAll('bdi, .wj-pdf-file-panel-more'), (part) => part.textContent);
    expect(buttons().map(texts)).toEqual([['one.txt', 'The first'], ['two.txt']]);

    buttons()[0].click();
    await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));

    expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toBe('one.txt');
    expect(spoken()).toBe('');
  });

  it('says under its name why one cannot be given', async () => {
    const { fixture, panel, buttons, spoken } = await opened(attachedFiles(FILES, true));
    buttons()[0].click();
    fixture.detectChanges();
    expect(buttons()[0].ariaDisabled).toBe('true');

    await vi.waitFor(() => expect(spoken()).toContain('one.txt: It needs a password'));

    expect(buttons()[0].ariaDisabled).toBeNull();
    const failure = panel.querySelector('li')!.querySelector('.wj-pdf-file-panel-failure')!;
    expect(failure.textContent).toContain('It needs a password');
  });

  it('says that there is none, and keeps the focus when the list goes away', async () => {
    const { panel, open, buttons } = await opened(attachedFiles(FILES));
    buttons()[1].focus();

    await open(emptyPages([[100, 100]]));

    expect(buttons()).toEqual([]);
    expect(panel.querySelector('.wj-pdf-file-panel-line')!.textContent).toBe(
      'This document has no attachments',
    );
    expect(document.activeElement).toBe(panel);
  });
});
