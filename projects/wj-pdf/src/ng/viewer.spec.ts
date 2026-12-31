import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  signal,
  viewChild,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideCssVarNamespacing } from '@angular/platform-browser';
import type { PDFDocumentProxy } from 'pdfjs-dist';

import { frames } from '../../testing/engine-host';
import { textPages } from '../../testing/raw-pdf';
import type { WjPdfConfig, WjPdfDefaults } from '../core/config';
import type { WjPdfZoom } from '../core/engine';
import { Loader, type WjPdfPasswordRequest, type WjPdfSource } from '../core/loader';
import type { WjPdfPageColors } from '../core/page-colors';
import type { WjPdfRotation } from '../core/rotation';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

/** Pages of 800 by 600, with 16 pixels above each. */
const THREE = '/wj-test/three.pdf';
const FIFTY = '/wj-test/fifty.pdf';
/** Its first page is "Page 1", in letters of 48 points. */
const SMALL = '/wj-test/small.pdf';
const ENCRYPTED = '/wj-test/encrypted.pdf';

const STYLES = 'wj-pdf-viewer { width: 1000px; height: 700px }';

/** An app that keeps its state in signals, and writes down each output. */
@Component({
  imports: [WjPdfViewer],
  template: `<wj-pdf-viewer
    [password]="password()"
    [rotation]="rotation()"
    [src]="src()"
    [wheelZoom]="wheelZoom()"
    [(page)]="page"
    [(zoom)]="zoom"
    (failed)="told('failed', $event.kind)"
    (loaded)="told('loaded', $event)"
    (pageFailed)="told('pageFailed', $event.page)"
    (passwordRequired)="asked($event)"
  />`,
  styles: STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(null);
  readonly password = signal<string | null>(null);
  readonly page = signal(1);
  readonly zoom = signal<WjPdfZoom>(1);
  readonly rotation = signal<WjPdfRotation>(0);
  readonly wheelZoom = signal(true);
  readonly viewer = viewChild.required(WjPdfViewer);
  readonly outputs: [name: string, value: unknown][] = [];
  readonly requests: WjPdfPasswordRequest[] = [];

  told(name: string, value: unknown): void {
    this.outputs.push([name, value]);
  }

  asked(request: WjPdfPasswordRequest): void {
    this.requests.push(request);
    this.told('passwordRequired', request.reason);
  }
}

/** An app without signals: only the outputs tell Angular that something has changed. */
@Component({
  imports: [WjPdfViewer],
  template: `<p>{{ page }} at {{ zoom }}</p>
    <wj-pdf-viewer [src]="src" [(page)]="page" [(zoom)]="zoom" />`,
  styles: STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PlainApp {
  readonly src = FIFTY;
  page = 1;
  zoom: WjPdfZoom = 1;
}

/** An app that follows also a turn that is not its own. */
@Component({
  imports: [WjPdfViewer],
  template: `<wj-pdf-viewer src="${SMALL}" [(rotation)]="rotation" />`,
  styles: STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TurnedApp {
  readonly rotation = signal<WjPdfRotation>(90);
  readonly viewer = viewChild.required(WjPdfViewer);
}

/** An app that leaves what it can to its defaults, as long as it says nothing. */
@Component({
  imports: [WjPdfViewer],
  template: `<wj-pdf-viewer [src]="src" [textLinks]="textLinks()" [pageColors]="pageColors()" />`,
  styles: STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class QuietApp {
  readonly src = textPages([[['See www.example.com', '20 0 0 20 50 700']]]);
  readonly textLinks = signal<boolean | undefined>(undefined);
  readonly pageColors = signal<WjPdfPageColors | null | undefined>(undefined);
  readonly viewer = viewChild.required(WjPdfViewer);
}

/** An app with a look of its own. `--global--` is for an app with a namespace, and harmless without. */
@Component({
  imports: [WjPdfViewer],
  template: `<wj-pdf-viewer src="${SMALL}" />`,
  styles: [
    STYLES,
    `
      wj-pdf-viewer {
        --global--wj-pdf-background: rgb(1 0 0);
        --global--wj-pdf-page-border-color: rgb(2 0 0);
        --global--wj-pdf-page-shadow: 0 3px 0 rgb(3 0 0);
        --global--wj-pdf-page-border-radius: 4px;
        --global--wj-pdf-page-waiting-color: rgb(5 0 0);
        --global--wj-pdf-selection-background: rgb(6 0 0);
        --global--wj-pdf-scrollbar-color: rgb(7 0 0) rgb(7 0 0);
        --global--wj-pdf-focus-ring-color: rgb(8 0 0);
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StyledApp {}

const elementOf = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 10 });

function scrollerOf(fixture: ComponentFixture<unknown>): HTMLElement {
  const scroller = elementOf(fixture).querySelector<HTMLElement>('.wj-pdf-scroller');
  if (!scroller) throw new Error('There is no scroller.');
  return scroller;
}

function zoomIn(fixture: ComponentFixture<unknown>): void {
  const init = { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100 };
  scrollerOf(fixture).dispatchEvent(new WheelEvent('wheel', init));
}

/** What all the documents of pdf.js have: it does not export the class. */
async function anyDocument(): Promise<PDFDocumentProxy> {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  const close = loader.load(THREE);
  await until(() => expect(loader.state().status).toBe('ready'));
  const state = loader.state();
  close();
  return Object.getPrototypeOf(state.status === 'ready' && state.document);
}

afterEach(() => vi.restoreAllMocks());

/** An app with these inputs from the start, when the document is open. */
async function opened(prepare: (app: App) => void = () => undefined) {
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  app.src.set(FIFTY);
  prepare(app);
  await until(() => expect(app.viewer().status()).toBe('ready'));
  await frames(5);
  return { app, fixture, viewer: app.viewer() };
}

describe('WjPdfViewer, the guide', () => {
  it('opens the same document again', async () => {
    TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
    const { app, fixture, viewer } = await opened();
    app.page.set(3);
    await frames(3);
    app.outputs.length = 0;
    app.src.set(FIFTY);
    await frames(3);
    expect(app.outputs).toEqual([]);

    const [src, page] = [app.src(), app.page()];
    app.src.set(null);
    afterNextRender(
      () => {
        app.src.set(src);
        app.page.set(page);
      },
      { injector: fixture.componentRef.injector },
    );
    await until(() => expect(app.outputs).toContainEqual(['loaded', expect.anything()]));
    await frames(5);
    expect(viewer.status()).toBe('ready');
    expect(viewer.page()).toBe(3);
    expect(app.page()).toBe(3);
  });
});

describe('WjPdfViewer', () => {
  it('says what is missing without provideWjPdf()', () => {
    expect(() => TestBed.createComponent(WjPdfViewer)).toThrow(
      'wj-pdf-viewer needs provideWjPdf()',
    );
  });

  describe('with provideWjPdf()', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
    });

    it('shows the pages of a document', async () => {
      const { app, fixture, viewer } = await opened((app) => app.src.set(THREE));
      expect(viewer.pageCount()).toBe(3);
      expect(viewer.progress()).toBe(1);
      expect(viewer.error()).toBeNull();
      expect(app.outputs).toEqual([['loaded', { pageCount: 3 }]]);
      const pages = elementOf(fixture).querySelectorAll<HTMLElement>('.wj-pdf-page');
      expect(Array.from(pages, ({ offsetTop }) => offsetTop)).toEqual([16, 632, 1248]);
      await until(() => expect(pages[0].querySelector('canvas')).not.toBeNull());
    });

    it('starts from the page and the zoom of the app', async () => {
      const { app, fixture, viewer } = await opened((app) => {
        app.page.set(20);
        app.zoom.set(0.5);
      });
      expect(viewer.effectiveZoom()).toBe(0.5);
      expect(scrollerOf(fixture).scrollTop).toBe(19 * 316);
      expect(app.page()).toBe(20);
    });

    it('follows the inputs that change', async () => {
      const { app, fixture, viewer } = await opened();
      app.page.set(9);
      app.zoom.set(2);
      await until(() => expect(scrollerOf(fixture).scrollTop).toBe(8 * 1216));
      app.zoom.set('page-width');
      await until(() => expect(viewer.effectiveZoom()).toBeGreaterThan(1.2));
      app.src.set(THREE);
      await until(() => expect(viewer.pageCount()).toBe(3));
      expect(app.page()).toBe(1);
      app.src.set(null);
      await until(() => expect(viewer.status()).toBe('idle'));
    });

    it('tells the app the page and the zoom of the reader', async () => {
      const { app, fixture } = await opened();
      scrollerOf(fixture).scrollTop = 4 * 616;
      await until(() => expect(app.page()).toBe(5));
      zoomIn(fixture);
      expect(app.zoom()).toBeCloseTo(Math.exp(0.1), 10);
      await until(() =>
        expect(scrollerOf(fixture).scrollTop).toBeCloseTo(4 * (600 * Math.exp(0.1) + 16), 0),
      );
      expect(app.page()).toBe(5);
    });

    it('leaves Ctrl and the wheel to the browser when the app wants', async () => {
      const { app, fixture } = await opened((app) => app.wheelZoom.set(false));
      zoomIn(fixture);
      expect(app.zoom()).toBe(1);
      app.wheelZoom.set(true);
      await fixture.whenStable();
      zoomIn(fixture);
      expect(app.zoom()).toBeCloseTo(Math.exp(0.1), 10);
    });

    it('keeps the text over the page at each zoom', async () => {
      const { app, fixture } = await opened();
      const page = elementOf(fixture).querySelector<HTMLElement>('.wj-pdf-page')!;
      await until(() => expect(page.querySelector('.wj-pdf-text')).not.toBeNull());
      const text = page.querySelector<HTMLElement>('.wj-pdf-text')!;
      const width = page.offsetWidth;
      app.zoom.set(2);
      await until(() => expect(page.offsetWidth).toBe(2 * width));
      expect(text.getBoundingClientRect().width).toBeCloseTo(2 * width, 0);
      expect(page.querySelector('.wj-pdf-text')).toBe(text);
    });

    it('does not touch the elements of the selected pages, also when others leave', async () => {
      const { fixture, viewer } = await opened((app) => app.page.set(3));
      const pages = () => [...elementOf(fixture).querySelectorAll<HTMLElement>('.wj-pdf-page')];
      const before = pages();
      expect(before.map(({ offsetTop }) => (offsetTop - 16) / 616)).toEqual([1, 2, 3, 4]);
      const selection = document.getSelection()!;
      selection.setBaseAndExtent(before[0], 0, before[2], 0);
      const tops = [1, 2, 3, 38, 39, 40, 41];
      await frames(5);
      viewer.goTo(40);
      await until(() =>
        expect(pages().map(({ offsetTop }) => (offsetTop - 16) / 616)).toEqual(tops),
      );
      expect(pages().slice(0, 3)).toEqual(before.slice(0, 3));
      // An element that is moved loses the selection.
      expect([selection.anchorNode, selection.focusNode]).toEqual([before[0], before[2]]);
      selection.removeAllRanges();
      await until(() => expect(pages()).toHaveLength(4));
      expect(before[0].isConnected).toBe(false);
    });

    it.each([[], [provideCssVarNamespacing('app')]])(
      'gives the letters their size, whatever the app calls its CSS variables: %#',
      async (...providers) => {
        TestBed.configureTestingModule({ providers });
        const { fixture } = await opened((app) => {
          app.src.set(SMALL);
          app.zoom.set(2);
        });
        const letters = () => elementOf(fixture).querySelector('.wj-pdf-text > span');
        await until(() => expect(letters()?.textContent).toBe('Page 1'));
        expect(letters()!.getBoundingClientRect().height).toBeCloseTo((2 * 48 * 96) / 72, 0);
      },
    );

    it('goes to a part of a page', async () => {
      const { app, fixture, viewer } = await opened();
      viewer.goTo(3, 0.5);
      expect(scrollerOf(fixture).scrollTop).toBe(2 * 616 + 300);
      await until(() => expect(app.page()).toBe(3));
    });

    it('asks for the password, and takes it from the request or from the input', async () => {
      const fixture = TestBed.createComponent(App);
      const app = fixture.componentInstance;
      app.src.set(ENCRYPTED);
      await until(() => expect(app.requests).toHaveLength(1));
      app.requests[0].submit('wrong');
      await until(() => expect(app.requests).toHaveLength(2));
      app.password.set('sesame');
      // The outputs come a moment after the status.
      await until(() =>
        expect(app.outputs).toEqual([
          ['passwordRequired', 'needed'],
          ['passwordRequired', 'wrong'],
          ['loaded', { pageCount: 3 }],
        ]),
      );
      expect(app.viewer().status()).toBe('ready');
    });

    it('tells of a document that cannot be opened', async () => {
      const app = TestBed.createComponent(App).componentInstance;
      app.src.set('/wj-test/damaged.pdf');
      await until(() => expect(app.outputs).toEqual([['failed', 'invalid']]));
      expect(app.viewer().status()).toBe('failed');
      expect(app.viewer().error()?.kind).toBe('invalid');
    });

    it('tells of a page that cannot be drawn', async () => {
      const documents = await anyDocument();
      const getPage = documents.getPage;
      vi.spyOn(documents, 'getPage').mockImplementation(function (this: PDFDocumentProxy, page) {
        return page === 2 ? Promise.reject(new Error('no page')) : getPage.call(this, page);
      });
      const { app } = await opened();
      await until(() => expect(app.outputs).toContainEqual(['pageFailed', 2]));
    });

    it('keeps an app without signals up to date', async () => {
      const fixture = TestBed.createComponent(PlainApp);
      const text = () => elementOf(fixture).querySelector('p')?.textContent;
      await until(() =>
        expect(elementOf(fixture).querySelectorAll('.wj-pdf-page').length).toBeGreaterThan(0),
      );
      await frames(5);
      scrollerOf(fixture).scrollTop = 4 * 616;
      await until(() => expect(text()).toBe('5 at 1'));
      zoomIn(fixture);
      await until(() => expect(text()).toBe(`5 at ${Math.exp(0.1)}`));
    });

    it('starts nothing when it is destroyed before its first render', async () => {
      const worker = vi.spyOn(window, 'Worker');
      const fixture = TestBed.createComponent(WjPdfViewer);
      fixture.componentRef.setInput('src', FIFTY);
      fixture.destroy();
      await frames(5);
      expect(fixture.componentInstance.status()).toBe('idle');
      expect(worker).not.toHaveBeenCalled();
    });

    it('closes the document when it is destroyed', async () => {
      const { fixture, viewer } = await opened();
      fixture.destroy();
      expect(viewer.status()).toBe('idle');
      expect(viewer.pageCount()).toBe(0);
    });

    it('fills the size that the app gives, also in a flex box', async () => {
      const { fixture } = await opened();
      expect(scrollerOf(fixture).offsetHeight).toBe(700);
      const app = elementOf(fixture);
      app.style.cssText = 'display: flex; flex-direction: column; height: 500px';
      const viewer = app.querySelector<HTMLElement>('wj-pdf-viewer');
      viewer?.style.setProperty('flex', '1 1 0');
      viewer?.style.setProperty('height', 'auto');
      expect(scrollerOf(fixture).offsetHeight).toBe(500);
    });

    it('is not seen when the app hides it', async () => {
      const { fixture } = await opened();
      const viewer = elementOf(fixture).querySelector<HTMLElement>('wj-pdf-viewer');
      if (viewer) viewer.hidden = true;
      expect(scrollerOf(fixture).offsetHeight).toBe(0);
    });

    it('leaves to the app the last word on its box', async () => {
      const { fixture } = await opened();
      const style = document.createElement('style');
      // Before the styles of the library, and as weak as a rule can be.
      style.textContent = 'wj-pdf-viewer { position: fixed }';
      document.head.prepend(style);
      const viewer = elementOf(fixture).querySelector('wj-pdf-viewer');
      expect(viewer && getComputedStyle(viewer).position).toBe('fixed');
      style.remove();
    });
  });
});

describe('WjPdfViewer, its rotation', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
  });

  it('turns the pages, and shows a whole one', async () => {
    const { app, fixture } = await opened((app) => app.src.set(SMALL));
    const pageOne = () => elementOf(fixture).querySelector('.wj-pdf-page')!.getBoundingClientRect();
    await until(() => expect(elementOf(fixture).querySelector('canvas')).not.toBeNull());
    const canvas = elementOf(fixture).querySelector('canvas')!;
    const { width, height } = pageOne();
    expect(height).toBeGreaterThan(width);

    app.rotation.set(90);
    await fixture.whenStable();
    expect(pageOne().width).toBeCloseTo(height, 1);
    expect(pageOne().height).toBeCloseTo(width, 1);
    const box = canvas.getBoundingClientRect();
    expect(box.width).toBeCloseTo(height, 0);
    expect(box.height).toBeCloseTo(width, 0);

    app.zoom.set('page-fit');
    await fixture.whenStable();
    expect(pageOne().height).toBeCloseTo(700 - 32, 0);
    // The height does not change at 180, but the class does.
    app.rotation.set(0);
    await fixture.whenStable();
    app.rotation.set(180);
    await fixture.whenStable();
    expect(elementOf(fixture).querySelector('.wj-pdf-content')!.className).toBe(
      'wj-pdf-content wj-pdf-turned-180',
    );
  });

  const turnOf = (fixture: ComponentFixture<unknown>) =>
    elementOf(fixture).querySelector('.wj-pdf-content')!.className.replace(/\D/g, '');

  it('keeps a turn that is not of the app, until the app gives another', async () => {
    const { app, fixture, viewer } = await opened((app) => app.src.set(SMALL));
    viewer.rotation.set(90);
    await fixture.whenStable();
    expect(turnOf(fixture)).toBe('90');
    app.zoom.set(2);
    await fixture.whenStable();
    expect(turnOf(fixture)).toBe('90');
    app.rotation.set(270);
    await fixture.whenStable();
    expect(turnOf(fixture)).toBe('270');
  });

  it('can be bound both ways', async () => {
    const fixture = TestBed.createComponent(TurnedApp);
    await fixture.whenStable();
    expect(turnOf(fixture)).toBe('90');
    fixture.componentInstance.viewer().rotation.set(180);
    await fixture.whenStable();
    expect(fixture.componentInstance.rotation()).toBe(180);
    expect(turnOf(fixture)).toBe('180');
  });
});

describe('WjPdfViewer, its defaults', () => {
  const links = (fixture: ComponentFixture<unknown>) =>
    Array.from(elementOf(fixture).querySelectorAll('a'), ({ href }) => href);
  async function openedWith(defaults?: WjPdfConfig['defaults']) {
    TestBed.configureTestingModule({
      providers: [provideWjPdf({ assets: '/wj-test/pdfjs/', defaults })],
    });
    const fixture = TestBed.createComponent(QuietApp);
    await until(() =>
      expect(elementOf(fixture).querySelector('.wj-pdf-text > span')).not.toBeNull(),
    );
    return { app: fixture.componentInstance, fixture };
  }

  it('are those of the library when the app gives none', async () => {
    const { app, fixture } = await openedWith();
    expect(app.viewer().zoom()).toBe('page-width');
    await frames(10);
    expect(links(fixture)).toEqual([]);
    app.textLinks.set(true);
    await until(() => expect(links(fixture)).toEqual(['https://www.example.com/']));
  });

  it('are a start for the zoom, and are followed for the links in the text', async () => {
    const defaults = signal<WjPdfDefaults>({ zoom: 'auto', textLinks: true });
    const { app, fixture } = await openedWith(defaults);
    expect(app.viewer().zoom()).toBe('auto');
    await until(() => expect(links(fixture)).toHaveLength(1));
    defaults.set({ zoom: 2, textLinks: false });
    await until(() => expect(links(fixture)).toEqual([]));
    expect(app.viewer().zoom()).toBe('auto');
    defaults.set({ textLinks: true });
    await until(() => expect(links(fixture)).toHaveLength(1));
    app.textLinks.set(false);
    await until(() => expect(links(fixture)).toEqual([]));
  });

  it('are a start for the tool of the pointer, and are followed for the colours', async () => {
    const night = { background: '#101828', foreground: '#e0d0b0' };
    const defaults = signal<WjPdfDefaults>({ pointerTool: 'hand', pageColors: night });
    const { app, fixture } = await openedWith(defaults);
    const isDark = () => !!elementOf(fixture).querySelector('.wj-pdf-dark-page');
    expect(app.viewer().pointerTool()).toBe('hand');
    await until(() => expect(isDark()).toBe(true));
    defaults.set({ pointerTool: 'text' });
    await until(() => expect(isDark()).toBe(false));
    expect(app.viewer().pointerTool()).toBe('hand');
    app.pageColors.set(night);
    await until(() => expect(isDark()).toBe(true));
    // What the app gives wins, also when it wants the colours of the file.
    app.pageColors.set(null);
    defaults.set({ pageColors: night });
    await frames(3);
    expect(isDark()).toBe(false);
  });
});

describe('WjPdfViewer, its place', () => {
  it('can be saved, and the reader can go back to it', async () => {
    TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
    const { viewer } = await opened();
    expect(viewer.place()).toEqual({ page: 1, position: 0 });
    expect([viewer.canGoBack(), viewer.back()]).toEqual([false, false]);
    viewer.goTo(5, 0.5);
    await until(() => expect(viewer.place()?.page).toBe(5));
    const saved = viewer.place()!;
    expect(saved.position).toBeCloseTo(0.5, 1);
    expect(viewer.canGoBack()).toBe(false);
    viewer.goTo(20, 0, { remember: true });
    await until(() => expect(viewer.page()).toBe(20));
    expect([viewer.canGoBack(), viewer.back()]).toEqual([true, true]);
    await until(() => expect(viewer.place()?.page).toBe(5));
    expect(viewer.place()!.position).toBeCloseTo(saved.position, 2);
  });
});

describe('WjPdfViewer, its look', () => {
  it.each([[], [provideCssVarNamespacing('app')]])(
    'takes its look from the app, whatever the app calls its CSS variables: %#',
    async (...providers) => {
      TestBed.configureTestingModule({
        providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' }), ...providers],
      });
      const fixture = TestBed.createComponent(StyledApp);
      const find = (name: string) => elementOf(fixture).querySelector<HTMLElement>(name)!;
      await until(() => expect(find('.wj-pdf-text > span')).not.toBeNull());
      const scroller = getComputedStyle(find('.wj-pdf-scroller'));
      expect(scroller.backgroundColor).toBe('rgb(1, 0, 0)');
      expect(scroller.scrollbarColor).toBe('rgb(7, 0, 0) rgb(7, 0, 0)');
      const page = getComputedStyle(find('.wj-pdf-page'));
      expect(page.outlineColor).toBe('rgb(2, 0, 0)');
      expect(page.boxShadow).toBe('rgb(3, 0, 0) 0px 3px 0px 0px');
      expect(page.borderRadius).toBe('4px');
      find('.wj-pdf-page').classList.add('wj-pdf-waiting');
      const light = getComputedStyle(find('.wj-pdf-page'), '::before');
      expect(light.backgroundImage).toContain('rgb(5, 0, 0)');
      // A variable of ours without `--global--` has another name with a namespace.
      expect(light.getPropertyValue('--light')).toBe(providers.length > 0 ? '' : 'rgb(5 0 0)');
      const selection = getComputedStyle(find('.wj-pdf-text > span'), '::selection');
      expect(selection.backgroundColor).toBe('rgb(6, 0, 0)');
      find('.wj-pdf-scroller').focus();
      expect(getComputedStyle(find('wj-pdf-viewer'), '::after').outlineColor).toBe('rgb(8, 0, 0)');
    },
  );
});
