import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { textPages } from '../../testing/raw-pdf';
import type { WjPdfCommands } from '../core/commands';
import type { WjPdfTexts } from '../core/texts';
import { WJ_PDF_IT } from '../core/texts-it';
import { provideWjPdf } from './provide';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

/** Two hits of "cat" on the first page, and one on the second. */
const cats = () =>
  textPages([
    [
      ['A cat.', '12 0 0 12 40 700'],
      ['Another Cat.', '12 0 0 12 40 600'],
    ],
    [['The last cat.', '12 0 0 12 40 700']],
  ]);

@Component({
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <form [style.width.px]="width()" (submit)="submitted.set(true)">
      <input id="other" />
      @if (hasToolbar()) {
        <wj-pdf-toolbar [commands]="commands()" [viewer]="viewer" [(searchOpen)]="isOpen" />
      }
      <wj-pdf-viewer #viewer [src]="src()" [(page)]="page" />
    </form>
  `,
  styles: 'wj-pdf-viewer { height: 700px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<Uint8Array | null>(cats());
  readonly width = signal(1000);
  readonly page = signal(1);
  readonly isOpen = signal(false);
  readonly submitted = signal(false);
  readonly hasToolbar = signal(true);
  readonly commands = signal<WjPdfCommands | null>(null);
  readonly toolbar = viewChild.required(WjPdfToolbar);
  readonly viewer = viewChild.required(WjPdfViewer);
}

async function opened(prepare?: (app: App) => void, texts?: Partial<WjPdfTexts>) {
  TestBed.configureTestingModule({
    providers: [provideWjPdf({ assets: '/wj-test/pdfjs/', texts })],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  await vi.waitFor(() => expect(app.viewer().status()).toBe('ready'), { timeout: 20_000 });
  await fixture.whenStable();

  const root = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const bar = () => root.querySelector<HTMLElement>('[role="search"]')!;
  const field = () => bar().querySelector('input')!;
  const button = (name: string) => {
    const all = Array.from(root.querySelectorAll<HTMLElement>('wj-pdf-search-bar button'));
    return all.find((each) => (each.ariaLabel ?? each.textContent.trim()) === name)!;
  };
  return {
    app,
    root,
    settle,
    bar,
    field,
    button,
    search: app.viewer().search,
    isShown: () => bar().matches(':popover-open'),
    result: () => bar().querySelector('.wj-pdf-toolbar-found')!.textContent,
    spoken: () => bar().querySelector('[role="status"]')!.textContent,
    selected: () => field().value.slice(field().selectionStart!, field().selectionEnd!),
    press: async (name: string) => {
      button(name).click();
      await settle();
    },
    write: async (text: string) => {
      field().value = text;
      field().dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    },
    /** Whether the browser may go on with the key. */
    key: async (key: string, init: KeyboardEventInit = {}, target: HTMLElement = field()) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      const goesOn = target.dispatchEvent(event);
      await settle();
      return goesOn;
    },
  };
}

describe('SearchBar', () => {
  it('finds what the reader writes, and goes through it', async () => {
    const { app, bar, button, field, isShown, key, press, result, spoken, write } = await opened();
    expect([isShown(), button('Find').ariaExpanded]).toEqual([false, 'false']);
    await press('Find');
    expect([isShown(), button('Find').ariaExpanded]).toEqual([true, 'true']);
    expect([bar().ariaLabel, field().ariaLabel]).toEqual(['Find', 'Find in the document']);
    expect(document.activeElement).toBe(field());
    expect(button('Next result').ariaDisabled).toBe('true');
    await write('cat');
    await vi.waitFor(() => expect(result()).toBe('1 of 3'), { timeout: 10_000 });
    await vi.waitFor(() => expect(spoken()).toBe('1 of 3, page 1'), { timeout: 10_000 });
    expect(await key('Enter')).toBe(false);
    expect(result()).toBe('2 of 3');
    expect(await key('Enter', { shiftKey: true })).toBe(false);
    expect(result()).toBe('1 of 3');
    await press('Previous result');
    expect([result(), spoken()]).toEqual(['3 of 3', '3 of 3, page 2']);
    await press('Next result');
    expect(result()).toBe('1 of 3');
    // The app may have the toolbar in a form.
    expect(app.submitted()).toBe(false);
  });

  it('says that there is nothing, and is off', async () => {
    const { button, press, result, search, write } = await opened();
    await press('Find');
    await write('no such text');
    await vi.waitFor(() => expect(result()).toBe('No results'), { timeout: 10_000 });
    expect(search.status()).toBe('done');
    expect(button('Next result').ariaDisabled).toBe('true');
    expect(button('Previous result').ariaDisabled).toBe('true');
  });

  it('has the switches of the search', async () => {
    const { button, press, search } = await opened();
    await press('Find');
    const names = ['Highlight all', 'Match case', 'Match accents', 'Whole words'];
    const pressed = () => names.map((name) => button(name).ariaPressed);
    expect(pressed()).toEqual(['true', 'false', 'false', 'false']);
    for (const name of names) {
      await press(name);
    }
    expect(pressed()).toEqual(['false', 'true', 'true', 'true']);
    expect([search.highlightAll(), search.matchCase()]).toEqual([false, true]);
    expect([search.matchAccents(), search.wholeWord()]).toEqual([true, true]);
  });

  it('closes with Esc and with its button, and gives the focus back', async () => {
    const { app, button, field, isShown, key, press, root, search, selected, write } =
      await opened();
    // The dialogs of Angular Material listen to the key, and do not ask who has used it.
    const outside = vi.fn();
    root.addEventListener('keydown', outside);
    await press('Find');
    await write('cat');
    await key('Enter');
    outside.mockClear();
    expect(await key('Escape')).toBe(false);
    expect(outside).not.toHaveBeenCalled();
    expect([isShown(), app.isOpen(), search.query()]).toEqual([false, false, '']);
    expect(document.activeElement).toBe(button('Find'));
    await key('Escape', {}, button('Find'));
    expect(outside).toHaveBeenCalledOnce();

    await press('Find');
    expect([search.query(), field().value, selected()]).toEqual(['cat', 'cat', 'cat']);
    await press('Close the search');
    expect(isShown()).toBe(false);
    expect(document.activeElement).toBe(button('Find'));
    await press('Find');
    await press('Find');
    expect(isShown()).toBe(false);
  });

  it('leaves the keys to who composes a word', async () => {
    const { field, isShown, key, press, search, write } = await opened();
    await press('Find');
    field().dispatchEvent(new CompositionEvent('compositionstart'));
    await write('にほ');
    expect(await key('Enter')).toBe(true);
    expect(await key('Escape')).toBe(true);
    expect([isShown(), search.current()]).toEqual([true, null]);
    field().dispatchEvent(new CompositionEvent('compositionend'));
    // The key that ends the word, in WebKit.
    expect(await key('Enter')).toBe(true);
    await vi.waitFor(async () => expect(await key('Enter')).toBe(false));
    expect(search.query()).toBe('にほ');
  });

  it('knows a word that begins at once after another', async () => {
    const { field, isShown, key, press } = await opened();
    await press('Find');
    for (const type of ['compositionstart', 'compositionend', 'compositionstart']) {
      field().dispatchEvent(new CompositionEvent(type));
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([await key('Enter'), await key('Escape'), isShown()]).toEqual([true, true, true]);
  });

  it('opens again with one click when the browser closed it', async () => {
    const { bar, isShown, press, root, settle } = await opened();
    await press('Find');
    const parent = root.parentElement!;
    root.remove();
    parent.append(root);
    await settle();
    expect(isShown()).toBe(false);
    await press('Find');
    expect([isShown(), bar().isConnected]).toEqual([true, true]);
  });

  it('stays, with its text, when another document comes', async () => {
    const { app, field, isShown, press, search, settle, write } = await opened();
    await press('Find');
    await write('cat');
    app.src.set(null);
    await settle();
    await vi.waitFor(() => expect(search.query()).toBe('cat'));
    expect([isShown(), field().value, field().disabled]).toEqual([true, 'cat', false]);
    app.src.set(cats());
    await vi.waitFor(() => expect(search.hits()).toHaveLength(3), { timeout: 20_000 });
  });
});

describe('SearchBar, what the app decides', () => {
  it('opens and closes with searchOpen, without the focus', async () => {
    const { app, field, isShown, root, search, settle } = await opened((made) =>
      made.isOpen.set(true),
    );
    expect(isShown()).toBe(true);
    expect(document.activeElement).not.toBe(field());
    search.query.set('cat');
    await settle();
    expect(field().value).toBe('cat');
    const other = root.querySelector<HTMLElement>('#other')!;
    other.focus();
    app.isOpen.set(false);
    await settle();
    expect([isShown(), search.query()]).toEqual([false, '']);
    expect(document.activeElement).toBe(other);
  });

  it('gives the focus back when the app closes it under the reader', async () => {
    const { app, button, press, settle } = await opened();
    await press('Find');
    app.isOpen.set(false);
    await settle();
    expect(document.activeElement).toBe(button('Find'));
  });

  it('gives the field to the reader with openSearch, also when it is open', async () => {
    const { app, field, isShown, root, selected, settle, write } = await opened();
    app.toolbar().openSearch();
    expect([isShown(), document.activeElement === field()]).toEqual([true, true]);
    await write('cat');
    root.querySelector<HTMLElement>('#other')!.focus();
    app.toolbar().openSearch();
    await settle();
    expect(app.isOpen()).toBe(true);
    expect([document.activeElement === field(), selected()]).toEqual([true, 'cat']);
  });

  it('goes away with its command, and closes', async () => {
    const { app, bar, isShown, press, search, settle, write, key } = await opened();
    await press('Find');
    await write('cat');
    await key('Enter');
    app.commands.set({ search: false });
    await settle();
    expect(bar()).toBeNull();
    expect([app.isOpen(), search.query()]).toEqual([false, '']);
    app.toolbar().openSearch();
    app.isOpen.set(true);
    await settle();
    expect(app.isOpen()).toBe(false);
    app.commands.set(null);
    await settle();
    expect(isShown()).toBe(false);
  });

  it('takes the marks away with the toolbar', async () => {
    const { app, key, press, search, settle, write } = await opened();
    await press('Find');
    await write('cat');
    await key('Enter');
    app.hasToolbar.set(false);
    await settle();
    expect(search.query()).toBe('');
  });
});

describe('SearchBar, its place', () => {
  it.each([1000, 420, 320])('is inside a toolbar of %d pixels, over the pages', async (width) => {
    const { bar, press, root } = await opened((app) => app.width.set(width), WJ_PDF_IT);
    const pages = root.querySelector('wj-pdf-viewer')!;
    const before = pages.getBoundingClientRect().top;
    await press('Cerca');
    const toolbar = root.querySelector('wj-pdf-toolbar')!.getBoundingClientRect();
    const box = bar().getBoundingClientRect();
    expect(pages.getBoundingClientRect().top).toBe(before);
    expect(box.top - toolbar.bottom).toBeCloseTo(8, 0);
    expect(box.left - toolbar.left).toBeCloseTo(8, 0);
    expect(box.right).toBeLessThanOrEqual(toolbar.right - 7);
    for (const part of bar().querySelectorAll('input, button')) {
      const { left, right, top, bottom } = part.getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(box.left);
      expect(right).toBeLessThanOrEqual(box.right);
      expect(top).toBeGreaterThanOrEqual(box.top);
      expect(bottom).toBeLessThanOrEqual(box.bottom);
    }
  });

  it('comes back over what enters the full screen, with the focus', async () => {
    const { bar, field, isShown, press } = await opened();
    await press('Find');
    const shown = vi.spyOn(bar(), 'showPopover');
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(shown).toHaveBeenCalledOnce();
    expect([isShown(), document.activeElement === field()]).toEqual([true, true]);
    // Something else of the page, as a film: the bar does not go over it.
    vi.spyOn(document, 'fullscreenElement', 'get').mockReturnValue(document.createElement('video'));
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(shown).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
    await press('Close the search');
    const again = vi.spyOn(bar(), 'showPopover');
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(again).not.toHaveBeenCalled();
  });
});
