import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import type { WjPdfConfig } from '../core/config';
import type { WjPdfPrinted } from '../core/print';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

let fixture: ComponentFixture<WjPdfViewer>;
let viewer: WjPdfViewer;
let printed: WjPdfPrinted[];

async function open(config: Partial<WjPdfConfig> = {}): Promise<void> {
  TestBed.configureTestingModule({
    providers: [provideWjPdf({ assets: '/wj-test/pdfjs/', ...config })],
  });
  fixture = TestBed.createComponent(WjPdfViewer);
  viewer = fixture.componentInstance;
  printed = [];
  viewer.printed.subscribe((event) => printed.push(event));
  fixture.componentRef.setInput('src', '/wj-test/links.pdf');
  await vi.waitFor(() => expect(viewer.status()).toBe('ready'), 10_000);
}

beforeEach(() => vi.spyOn(window, 'print').mockImplementation(() => undefined));

afterEach(() => vi.restoreAllMocks());

describe('WjPdfViewer, the print', () => {
  it('uses its own options, then those of all the viewers, each alone', async () => {
    const all = signal([1, 2]);
    await open({ defaults: () => ({ printOptions: { pages: all(), notes: false } }) });
    expect(viewer.pagesToPrint()).toEqual([1, 2]);
    all.set([2]);
    expect(viewer.pagesToPrint()).toEqual([2]);
    fixture.componentRef.setInput('printOptions', { resolution: 72 });
    expect(viewer.pagesToPrint()).toEqual([2]);
    fixture.componentRef.setInput('printOptions', { pages: [1] });
    expect(viewer.pagesToPrint()).toEqual([1]);
    expect(viewer.pagesToPrint({ pages: [2, 1] })).toEqual([2, 1]);
  });

  it('is started, followed and told', async () => {
    await open();
    const result = viewer.print({ pages: [1] });
    expect(viewer.printing()).toEqual({ done: 0, total: 1 });
    expect(await result).toBe(true);
    expect(viewer.printing()).toBeNull();
    expect(printed).toEqual([{ pages: [1] }]);
  });

  it('is stopped', async () => {
    await open();
    const result = viewer.print();
    viewer.cancelPrint();
    expect(await result).toBe(false);
    expect(printed).toEqual([]);
  });

  it('leaves nothing in the app when the viewer goes away', async () => {
    await open();
    expect(await viewer.print({ pages: [1] })).toBe(true);
    expect(document.querySelector('.wj-pdf-print')).not.toBeNull();
    window.dispatchEvent(new Event('beforeprint'));
    window.dispatchEvent(new Event('afterprint'));
    fixture.destroy();
    expect(document.querySelector('.wj-pdf-print')).toBeNull();
  });
});

describe('WjPdfViewer, the focus', () => {
  it('is told to the app', async () => {
    await open();
    const scroller = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.wj-pdf-scroller',
    )!;
    scroller.focus();
    expect(viewer.focused()).toBe(true);
    scroller.blur();
    expect(viewer.focused()).toBe(false);
  });
});
