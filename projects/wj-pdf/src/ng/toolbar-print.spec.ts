import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { deferred } from '../../testing/deferred';
import { frames } from '../../testing/engine-host';
import type { WjPdfCommands } from '../core/commands';
import { WjPdfError } from '../core/errors';
import type { WjPdfPrintProgress } from '../core/print';
import { provideWjPdf } from './provide';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

@Component({
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    @if (hasToolbar()) {
      <wj-pdf-toolbar
        [commands]="commands()"
        [viewer]="other() ?? viewer"
        (printFailed)="failures.push($event)"
      />
    }
    <wj-pdf-viewer #viewer [src]="src()" />
    <button type="button">of the app</button>
  `,
  // Wide enough for the button to be there.
  styles: ':host { display: block; width: 1000px } wj-pdf-viewer { height: 500px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<string | null>('/wj-test/fifty.pdf');
  readonly commands = signal<WjPdfCommands | null>(null);
  readonly hasToolbar = signal(true);
  readonly other = signal<WjPdfViewer | null>(null);
  readonly failures: WjPdfError[] = [];
  readonly viewer = viewChild.required(WjPdfViewer);
}

/** The viewer, with a print that goes on as the test says. */
function printed(viewer: WjPdfViewer, total: number) {
  const printing = signal<WjPdfPrintProgress | null>(null);
  let answer = deferred<boolean>();
  const print = vi.fn(() => {
    answer = deferred<boolean>();
    printing.set({ done: 0, total });
    return answer.promise;
  });
  const cancelPrint = vi.fn(() => {
    printing.set(null);
    answer.resolve(false);
  });
  const pages = Array.from({ length: total }, (_, index) => index + 1);
  const fake = Object.create(viewer, {
    printing: { value: printing },
    print: { value: print },
    cancelPrint: { value: cancelPrint },
    pagesToPrint: { value: () => pages },
  }) as WjPdfViewer;
  return { fake, printing, print, cancelPrint, end: () => answer };
}

async function opened(total = 99) {
  TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  await fixture.whenStable();
  await vi.waitFor(() => expect(app.viewer().status()).toBe('ready'), { timeout: 20_000 });
  const viewer = printed(app.viewer(), total);
  app.other.set(viewer.fake);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const bar = root.querySelector<HTMLElement>('wj-pdf-toolbar')!;
  const button = bar.querySelector<HTMLElement>('[aria-label="Print"]')!;
  const dialog = () => bar.querySelector<HTMLElement>('dialog:popover-open');
  const inWindow = (name: string) =>
    Array.from(dialog()?.querySelectorAll('button') ?? []).find(
      (each) => each.textContent.trim() === name,
    )!;
  const press = async (element: HTMLElement) => {
    element.focus();
    element.click();
    await fixture.whenStable();
  };
  const key = (from: HTMLElement, init: KeyboardEventInit = { key: 'p', ctrlKey: true }) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    from.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const spoken = () => bar.querySelector(':scope > [role="status"]')!.textContent.trim();
  return { app, fixture, root, bar, button, dialog, inWindow, press, key, spoken, ...viewer };
}

afterEach(() => vi.restoreAllMocks());

describe('WjPdfToolbar, the print', () => {
  it('shows how far it is, and takes the window away at the end', async () => {
    const { button, dialog, press, spoken, printing, fixture, end } = await opened();
    expect(spoken()).toBe('');
    await press(button);
    expect(dialog()!.textContent).toContain('Preparing page 1 of 99');
    expect(spoken()).toBe('Preparing page 1 of 99');
    expect(button.ariaDisabled).toBe('true');
    printing.set({ done: 12, total: 99 });
    await fixture.whenStable();
    expect(dialog()!.textContent).toContain('Preparing page 13 of 99');
    expect(dialog()!.querySelector<HTMLElement>('.wj-pdf-toolbar-arrived')!.style.inlineSize).toBe(
      '12%',
    );
    expect(spoken()).toBe('Preparing page 1 of 99');
    printing.set(null);
    await fixture.whenStable();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(spoken()).toBe('The pages are ready to print');
    end().resolve(true);
    await frames(2);
    await fixture.whenStable();
    expect(button.ariaDisabled).toBe('false');
  });

  it('stops with its button and with Escape, which goes no further', async () => {
    const { root, button, dialog, inWindow, press, key, fixture, cancelPrint, print } =
      await opened();
    await press(button);
    expect(document.activeElement).toBe(inWindow('Cancel'));
    await press(inWindow('Cancel'));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button);
    await press(button);
    const heard = vi.fn();
    root.addEventListener('keydown', heard);
    expect(key(inWindow('Cancel'), { key: 'Escape' })).toBe(true);
    await fixture.whenStable();
    expect(dialog()).toBeNull();
    expect(heard).not.toHaveBeenCalled();
    expect(print).toHaveBeenCalledTimes(2);
    expect(cancelPrint).toHaveBeenCalledTimes(2);
  });

  it('is in the menu too', async () => {
    const { bar, dialog, press } = await opened();
    const menu = bar.querySelector<HTMLElement>('.wj-pdf-toolbar-menu')!;
    await press(bar.querySelector<HTMLElement>('[aria-label="More commands"]')!);
    expect(menu.matches(':popover-open')).toBe(true);
    const entry = Array.from(menu.querySelectorAll('button')).find(
      (each) => each.textContent.trim() === 'Print',
    )!;
    await press(entry);
    expect(menu.matches(':popover-open')).toBe(false);
    expect(dialog()).not.toBeNull();
  });

  it('shows nothing of the print of the app', async () => {
    const { button, dialog, spoken, fake, fixture } = await opened();
    void fake.print();
    await fixture.whenStable();
    expect(button.ariaDisabled).toBe('true');
    expect(dialog()).toBeNull();
    expect(spoken()).toBe('');
  });

  it('asks first when the pages are many', async () => {
    const { app, button, dialog, inWindow, press, print, fixture } = await opened(1200);
    await press(button);
    expect(print).not.toHaveBeenCalled();
    expect(dialog()!.textContent).toContain('Preparing 1,200 pages takes time');
    expect(dialog()!.textContent).toContain('It is better to download the file');
    app.commands.set({ download: false });
    await fixture.whenStable();
    expect(dialog()!.textContent).not.toContain('download');
    expect(document.activeElement).toBe(inWindow('Cancel'));
    await press(inWindow('Print'));
    expect(print).toHaveBeenCalledTimes(1);
    expect(dialog()!.textContent).toContain('Preparing page 1 of 1,200');
    expect(inWindow('Print')).toBeUndefined();
    expect(document.activeElement).toBe(inWindow('Cancel'));
  });
});

describe('WjPdfToolbar, the key of the print', () => {
  it('prints with the focus in the toolbar or in its viewer, and nowhere else', async () => {
    const { app, root, bar, button, key, print, cancelPrint, fixture } = await opened();
    const ofTheApp = root.querySelector<HTMLElement>(':scope > button')!;
    ofTheApp.focus();
    expect(key(ofTheApp)).toBe(false);
    const field = bar.querySelector<HTMLElement>('input[inputmode="numeric"]')!;
    expect(key(field)).toBe(true);
    expect(print).toHaveBeenCalledTimes(1);
    // While one is on its way, the browser must not print by itself.
    expect(key(button)).toBe(true);
    expect(print).toHaveBeenCalledTimes(1);
    cancelPrint();
    await fixture.whenStable();
    const pages = root.querySelector<HTMLElement>('.wj-pdf-scroller')!;
    pages.focus();
    expect(app.viewer().focused()).toBe(true);
    expect(key(pages)).toBe(true);
    expect(print).toHaveBeenCalledTimes(2);
  });

  it('leaves the key to the browser without a document, and without the command', async () => {
    const { app, bar, key, print, fixture } = await opened();
    // This one stays, whatever the commands are.
    const field = bar.querySelector<HTMLElement>('input[inputmode="numeric"]')!;
    app.commands.set({ print: false });
    await fixture.whenStable();
    expect(key(field)).toBe(false);
    app.commands.set(null);
    app.src.set(null);
    await fixture.whenStable();
    expect(key(field)).toBe(false);
    expect(field.isConnected).toBe(true);
    expect(print).not.toHaveBeenCalled();
  });

  it('begins nothing behind a window of the toolbar, and keeps the key', async () => {
    const { bar, key, print } = await opened();
    const window = document.createElement('dialog');
    bar.append(window);
    window.showModal();
    expect(key(window)).toBe(true);
    expect(print).not.toHaveBeenCalled();
    window.close();
    expect(key(window)).toBe(true);
    expect(print).toHaveBeenCalledTimes(1);
  });
});

describe('WjPdfToolbar, a print that does not get to its end', () => {
  it('tells the app why, unless the toolbar is gone', async () => {
    const { app, button, dialog, press, spoken, printing, cancelPrint, end, fixture } =
      await opened();
    const broken = new WjPdfError('invalid', new Error('page 3'));
    await press(button);
    printing.set(null);
    end().reject(broken);
    await frames(2);
    await fixture.whenStable();
    expect(app.failures).toEqual([broken]);
    expect(dialog()).toBeNull();
    expect(spoken()).toBe('');
    // Angular warns of an output that is used after the end.
    const warned = vi.spyOn(console, 'warn');
    await press(button);
    const last = end();
    // It fails before it hears that it has to stop.
    cancelPrint.mockImplementation(() => printing.set(null));
    app.hasToolbar.set(false);
    fixture.detectChanges();
    last.reject(broken);
    await frames(2);
    expect(app.failures).toHaveLength(1);
    expect(warned).not.toHaveBeenCalled();
  });

  it.each<[string, (app: App) => void]>([
    ['the toolbar', (app) => app.hasToolbar.set(false)],
    ['the command', (app) => app.commands.set({ print: false })],
  ])('stops when %s goes away', async (_, take) => {
    const { app, button, press, cancelPrint, fixture } = await opened();
    await press(button);
    take(app);
    await fixture.whenStable();
    expect(cancelPrint).toHaveBeenCalledTimes(1);
  });
});
