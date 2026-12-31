import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { readPicture } from '../core/picture-file';
import type { WjPdfSignature } from '../core/signatures';
import { pictureOf } from '../../testing/pictures';
import { provideWjPdf } from './provide';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

@Component({
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <div [style.width.px]="width()">
      <wj-pdf-toolbar [commands]="{ notes: true }" [viewer]="viewer" [(signatures)]="signatures" />
      <wj-pdf-viewer #viewer [src]="src()" />
    </div>
  `,
  styles: 'wj-pdf-viewer { height: 500px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<string | null>('/wj-test/small.pdf');
  readonly width = signal(1100);
  readonly signatures = signal<readonly WjPdfSignature[]>([]);
  readonly viewer = viewChild.required(WjPdfViewer);
}

const FAILURE = '.wj-pdf-toolbar-failure:popover-open';

async function opened(prepare?: (app: App) => void) {
  TestBed.configureTestingModule({
    providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  const { notes, status } = app.viewer();
  const bar = (fixture.nativeElement as HTMLElement).querySelector('wj-pdf-toolbar')!;
  await vi.waitFor(
    () => {
      expect(status()).toBe(app.src() ? 'ready' : 'idle');
      expect(bar.querySelector('.wj-pdf-note-buttons')).not.toBeNull();
    },
    { timeout: 20_000 },
  );
  await fixture.whenStable();

  const nameOf = (each: HTMLElement) =>
    each.ariaLabel ??
    each.closest('label')?.textContent.trim() ??
    each.querySelector('img')?.alt ??
    each.textContent.trim();
  const dialog = () => bar.querySelector<HTMLDialogElement>('dialog[open]');
  const find = <E extends HTMLElement = HTMLElement>(name: string) =>
    // While the window is open, only what is in it can be pressed.
    Array.from((dialog() ?? bar).querySelectorAll<E>('button, input'))
      .filter((each) => each.getClientRects().length > 0)
      .find((each) => nameOf(each) === name)!;
  const press = async (name: string) => {
    find(name).click();
    await fixture.whenStable();
  };
  return {
    app,
    bar,
    dialog,
    find,
    fixture,
    notes,
    press,
    open: async () => {
      find('Add a signature').focus();
      await press('Add a signature');
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
    },
    type: async (name: string, text: string) => {
      const field = find<HTMLInputElement>(name);
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    },
    draw: async () => {
      const pad = bar.querySelector('.wj-pdf-signature-lines')!;
      const { left, top } = pad.getBoundingClientRect();
      for (const [name, x] of [
        ['pointerdown', 20],
        ['pointermove', 90],
      ] as const) {
        pad.dispatchEvent(
          new PointerEvent(name, { clientX: left + x, clientY: top + x / 2, buttons: 1 }),
        );
      }
      await fixture.whenStable();
    },
  };
}

const kept = async (id: string, name: string): Promise<WjPdfSignature> => ({
  id,
  name,
  data: (await readPicture(await pictureOf('png', 60, 20)))!.data,
});

beforeEach(() => {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue(undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('The window for a signature', () => {
  it('puts what is drawn on the page, and gives it the focus', async () => {
    const { app, dialog, draw, find, notes, open, press } = await opened();
    await open();
    expect(find('Add').ariaDisabled).toBe('true');
    await press('Add');
    expect(dialog()).not.toBeNull();
    await draw();
    await press('Red');
    await press('Add');
    expect(dialog()).toBeNull();
    await vi.waitFor(() => expect(notes.notes()).toHaveLength(1));
    const [note] = notes.notes();
    expect(note).toMatchObject({ kind: 'picture', alt: 'Signature' });
    expect((note as { width: number }).width).toBeLessThanOrEqual(150);
    await vi.waitFor(() => expect(document.activeElement!.className).toContain('note-frame'));
    expect(app.signatures()).toEqual([]);
  });

  it('begins the drawing again', async () => {
    const { draw, find, open, press } = await opened();
    await open();
    await draw();
    expect(find('Add').ariaDisabled).toBe('false');
    await press('Clear');
    expect(find('Add').ariaDisabled).toBe('true');
  });

  it('keeps what is typed when the reader wants, and has it the next time', async () => {
    const { app, dialog, notes, open, press, type } = await opened();
    await open();
    await press('Type');
    await type('Your name', 'Ada');
    await press('Keep it in the list');
    await press('Add');
    await vi.waitFor(() => expect(notes.notes()).toMatchObject([{ alt: 'Ada' }]));
    expect(app.signatures()).toMatchObject([{ name: 'Ada' }]);
    await open();
    await press('Ada');
    expect(dialog()).toBeNull();
    await vi.waitFor(() =>
      expect(notes.notes()).toMatchObject([{ alt: 'Ada' }, { kind: 'picture', alt: 'Ada' }]),
    );
    expect(app.signatures()).toHaveLength(1);
  });

  it('shows those of the app, and deletes one', async () => {
    const [ada, bob] = [await kept('a', 'Ada'), await kept('b', 'Bob')];
    const wrong = { ...ada, id: 'c', name: 'Eve', data: 'https://example.com/eve.png' };
    const { app, dialog, find, open, press } = await opened((one) =>
      one.signatures.set([ada, wrong, bob]),
    );
    await open();
    expect(Array.from(dialog()!.querySelectorAll('img'), (each) => each.alt)).toEqual([
      'Ada',
      'Bob',
    ]);
    await press('Delete Ada');
    // What is not shown is not ours to delete.
    expect(app.signatures()).toEqual([wrong, bob]);
    expect(document.activeElement).toBe(find('Draw'));
    await press('Delete Bob');
    expect(dialog()!.querySelector('ul')).toBeNull();
  });

  it('tells when one that is kept cannot be read', async () => {
    const ada = await kept('a', 'Ada');
    const { bar, notes, open, press } = await opened((one) =>
      one.signatures.set([{ ...ada, data: ada.data.replace(/.{8}$/, '=a=a=a=a') }]),
    );
    await open();
    await press('Ada');
    await vi.waitFor(() => expect(bar.querySelector(FAILURE)).not.toBeNull());
    expect(notes.notes()).toEqual([]);
  });

  it('takes a picture from a file, with its description', async () => {
    const { bar, dialog, fixture, notes, open, press, type } = await opened();
    await open();
    await press('Picture');
    const picker = dialog()!.querySelector<HTMLInputElement>('input[type="file"]')!;
    const click = vi.spyOn(picker, 'click').mockReturnValue(undefined);
    await press('Choose a picture');
    expect(click).toHaveBeenCalledOnce();
    const choose = (...files: File[]) => {
      const data = new DataTransfer();
      files.forEach((file) => data.items.add(file));
      picker.files = data.files;
      picker.dispatchEvent(new Event('change'));
    };
    choose();
    choose(new File(['words'], 'ada.png'));
    const alert = dialog()!.querySelector('[role="alert"]')!;
    await vi.waitFor(() => expect(alert.textContent).toContain('must be a PNG'));
    choose(new File([await pictureOf('png', 40, 20)], 'ada.png'));
    await vi.waitFor(() => expect(dialog()!.querySelector('img')).not.toBeNull());
    await fixture.whenStable();
    expect(alert.textContent.trim()).toBe('');
    await type('Description', 'Of Ada');
    await press('Add');
    await vi.waitFor(() => expect(notes.notes()).toMatchObject([{ alt: 'Of Ada', width: 100 }]));
    expect(bar.querySelector(FAILURE)).toBeNull();
  });

  it('gives the focus back when it is closed, and begins again the next time', async () => {
    const { bar, dialog, draw, find, open, press } = await opened();
    await open();
    await draw();
    await press('Cancel');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(find('Add a signature'));
    await vi.waitFor(() => expect(bar.querySelector('dialog')).toBeNull());
    await open();
    expect(find('Add').ariaDisabled).toBe('true');
  });

  it('leaves the keys to itself', async () => {
    const { dialog, fixture, notes, open } = await opened();
    const outside = vi.fn();
    (fixture.nativeElement as HTMLElement).addEventListener('keydown', outside);
    notes.tool.set('drawing');
    await open();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    dialog()!.querySelector('input')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(notes.tool()).toBe('drawing');
    // A dialog of the app around the toolbar would close too.
    expect(outside).not.toHaveBeenCalled();
  });

  it('does not send a form of the app around the toolbar', async () => {
    const { dialog, draw, fixture, open, press } = await opened();
    const outside = vi.fn();
    (fixture.nativeElement as HTMLElement).addEventListener('submit', outside);
    await open();
    await draw();
    await press('Add');
    expect(dialog()).toBeNull();
    expect(outside).not.toHaveBeenCalled();
  });

  it('tells when there is no room on the page', async () => {
    const { app, bar, draw, fixture, open, press } = await opened();
    await open();
    await draw();
    app.src.set(null);
    await fixture.whenStable();
    await press('Add');
    await vi.waitFor(() => expect(bar.querySelector(FAILURE)).not.toBeNull());
    expect(bar.querySelector(FAILURE)!.textContent).toContain('The signature was not added');
  });

  it('opens from the menu where the toolbar is narrow, and never without a document', async () => {
    const { app, bar, dialog, find, fixture, open, press } = await opened((one) =>
      one.width.set(700),
    );
    find('Notes').focus();
    await press('Notes');
    await open();
    expect(bar.querySelector(':popover-open')).toBeNull();
    await press('Cancel');
    expect(document.activeElement).toBe(find('Notes'));
    app.src.set(null);
    await fixture.whenStable();
    await press('Notes');
    await press('Add a signature');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(dialog()).toBeNull();
  });
});
