import { ChangeDetectionStrategy, Component, LOCALE_ID, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PDFDocumentProxy } from 'pdfjs-dist';

import { frames } from '../../testing/engine-host';
import { FalseScreen } from '../../testing/false-screen';
import { Loader } from '../core/loader';
import type { WjPdfTexts } from '../core/texts';
import { WJ_PDF_IT } from '../core/texts-it';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

/** What the viewer says of the document and of its pages, first of all to a screen reader. */
@Component({
  imports: [WjPdfViewer],
  template: `<wj-pdf-viewer [label]="label()" [page]="page()" [src]="src()" [zoom]="1" />`,
  styles: 'wj-pdf-viewer { width: 1000px; height: 700px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<string | null>('/wj-test/fifty.pdf');
  readonly page = signal(1);
  readonly label = signal<string | null>(null);
  readonly viewer = viewChild.required(WjPdfViewer);
}

const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 10 });

async function opened(texts?: () => Partial<WjPdfTexts>, src = '/wj-test/fifty.pdf') {
  TestBed.configureTestingModule({
    providers: [
      provideWjPdf({ assets: '/wj-test/pdfjs/', texts }),
      { provide: LOCALE_ID, useValue: 'en-US' },
    ],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  app.src.set(src);
  await until(() => expect(app.viewer().status()).toBe('ready'));
  await frames(5);
  const root = fixture.nativeElement as HTMLElement;
  return {
    app,
    scroller: root.querySelector<HTMLElement>('.wj-pdf-scroller')!,
    pages: () => [...root.querySelectorAll('.wj-pdf-page')],
    status: () => root.querySelector('[role=status]')!,
    lines: () => [...root.querySelectorAll('.wj-pdf-page-message')],
  };
}

const nameOf = (element: Element) => element.getAttribute('aria-label');

/** What all the documents of pdf.js have: it does not export the class. */
async function breakPage(broken: number): Promise<void> {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  const close = loader.load('/wj-test/three.pdf');
  await until(() => expect(loader.state().status).toBe('ready'));
  const state = loader.state();
  close();
  const documents: PDFDocumentProxy = Object.getPrototypeOf(
    state.status === 'ready' && state.document,
  );
  const getPage = documents.getPage;
  vi.spyOn(documents, 'getPage').mockImplementation(function (this: PDFDocumentProxy, page) {
    return page === broken ? Promise.reject(new Error('no page')) : getPage.call(this, page);
  });
}

afterEach(() => vi.restoreAllMocks());

describe('WjPdfViewer, the buttons of its presentation', () => {
  it('are only there meanwhile, and turn and end it', async () => {
    const screen = new FalseScreen();
    const { app, scroller } = await opened(() => ({ endPresentation: 'Basta' }));
    const viewer = scroller.parentElement!;
    const buttons = () => [...viewer.querySelectorAll('button')];
    expect([app.viewer().canPresent(), app.viewer().presenting()]).toEqual([true, false]);
    expect(buttons()).toEqual([]);
    await expect(app.viewer().present()).resolves.toBe(true);
    await frames(3);
    expect(screen.top).toBe(viewer);
    expect(viewer.classList.contains('wj-pdf-presenting')).toBe(true);
    expect(buttons().map((button) => button.textContent.trim())).toEqual([
      'Previous page',
      'Next page',
      'Basta',
    ]);
    const [previous, next, end] = buttons();
    const holder = previous.parentElement!;
    expect(getComputedStyle(holder).opacity).toBe('0');
    next.focus();
    expect(getComputedStyle(holder).opacity).toBe('1');
    expect(previous.ariaDisabled).toBe('true');
    next.click();
    await frames(3);
    expect([app.viewer().page(), previous.ariaDisabled]).toEqual([2, 'false']);
    previous.click();
    await frames(3);
    expect(previous.ariaDisabled).toBe('true');
    end.click();
    await frames(3);
    expect([app.viewer().presenting(), screen.top, buttons()]).toEqual([false, null, []]);
  });

  it('does not begin twice, and the app can end it', async () => {
    const screen = new FalseScreen();
    const { app } = await opened();
    await app.viewer().present();
    await app.viewer().present();
    expect(screen.asked).toBe(1);
    app.viewer().stopPresenting();
    expect(app.viewer().presenting()).toBe(false);
  });
});

describe('WjPdfViewer, its names', () => {
  it('names the document, in the words of the app when it gives them', async () => {
    const { app, scroller } = await opened();
    expect(scroller.getAttribute('role')).toBe('region');
    expect(nameOf(scroller)).toBe('PDF document');
    app.label.set('The lease of 2026');
    await frames(3);
    expect(nameOf(scroller)).toBe('The lease of 2026');
    app.label.set('');
    await frames(3);
    expect(nameOf(scroller)).toBe('PDF document');
  });

  it('names each page, with the numbers of the language', async () => {
    const { pages: hosts } = await opened(() => ({
      documentPage: (page, count) => `${page} / ${count}`,
    }));
    expect(hosts()[0].getAttribute('role')).toBe('region');
    expect(hosts().map(nameOf).slice(0, 2)).toEqual(['1 / 50', '2 / 50']);
  });

  it('follows the language of the app', async () => {
    const texts = signal<Partial<WjPdfTexts>>({});
    const { scroller, pages } = await opened(() => texts());
    expect(nameOf(pages()[0])).toBe('Page 1 of 50');
    texts.set(WJ_PDF_IT);
    await frames(3);
    expect(nameOf(scroller)).toBe('Documento PDF');
    expect(nameOf(pages()[0])).toBe('Pagina 1 di 50');
  });

  it('says the pages after a turn, one band at a time', async () => {
    const { app, scroller } = await opened();
    const told = () => [...scroller.parentElement!.querySelectorAll('[role=status]')][1];
    app.viewer().scroll.set('page');
    app.viewer().zoom.set(0.5);
    await frames(6);
    expect(told().textContent).toBe('');
    app.viewer().goToNext();
    await until(() => expect(told().textContent).toBe('Page 2 of 50'));
    app.viewer().spread.set('even');
    await until(() => expect(told().textContent).toBe('Pages 2 and 3 of 50'));
    app.viewer().goToPrevious();
    await until(() => expect(told().textContent).toBe('Page 1 of 50'));
  });

  it('can always have the focus of the keyboard', async () => {
    const { scroller } = await opened();
    expect(scroller.getAttribute('tabindex')).toBe('0');
  });
});

describe('WjPdfViewer, a copy of the whole document', () => {
  function copy(scroller: Element): void {
    const clipboardData = new DataTransfer();
    const init = { bubbles: true, cancelable: true, clipboardData };
    scroller.dispatchEvent(new ClipboardEvent('copy', init));
  }

  it('is told to the reader, in the language of the app', async () => {
    let end: () => void = () => undefined;
    const write = vi.spyOn(navigator.clipboard, 'write');
    write.mockImplementation(() => new Promise((_, refuse) => (end = () => refuse(new Error()))));
    const texts = signal<Partial<WjPdfTexts>>({});
    const { app, scroller, status } = await opened(() => texts(), '/wj-test/mixed.pdf');
    expect(status().textContent).toBe('');
    await until(() => expect(scroller.querySelector('.wj-pdf-text > span')).toBeTruthy());
    app.viewer().selectAll();
    copy(scroller);
    await frames(3);
    expect(status().textContent).toBe('Copying');
    expect(getComputedStyle(scroller.querySelector('.wj-pdf-text > span')!).cursor).toBe(
      'progress',
    );
    end();
    await until(() =>
      expect(status().textContent).toMatch(/^Copied\. Pages without their text: \d+$/),
    );
    expect(scroller.classList.contains('wj-pdf-copying')).toBe(false);
    texts.set(WJ_PDF_IT);
    await frames(3);
    expect(status().textContent).toMatch(/^Copiato\. Pagine senza il loro testo: \d+$/);
    app.src.set('/wj-test/small.pdf');
    await until(() => expect(app.viewer().pageCount()).toBe(3));
    await frames(3);
    expect(status().textContent).toBe('');
  });
});

describe('WjPdfViewer, a page that cannot be shown', () => {
  it('says so in the page, and no more of the next document', async () => {
    await breakPage(2);
    const { app, pages, lines } = await opened();
    await until(() => expect(lines()).toHaveLength(1));
    expect(pages()[1].contains(lines()[0])).toBe(true);
    expect(lines()[0].textContent).toBe('This page cannot be shown');
    const line = getComputedStyle(lines()[0]);
    expect(line.userSelect || line.getPropertyValue('-webkit-user-select')).toBe('none');
    vi.restoreAllMocks();
    app.src.set('/wj-test/three.pdf');
    await until(() => expect(app.viewer().pageCount()).toBe(3));
    await frames(5);
    expect(lines()).toHaveLength(0);
  });

  it('says nothing when the app gives an empty text', async () => {
    await breakPage(2);
    const texts = signal<Partial<WjPdfTexts>>({});
    const { lines } = await opened(() => texts());
    await until(() => expect(lines()).toHaveLength(1));
    texts.set({ pageNotShown: '' });
    await frames(3);
    expect(lines()).toHaveLength(0);
  });
});
