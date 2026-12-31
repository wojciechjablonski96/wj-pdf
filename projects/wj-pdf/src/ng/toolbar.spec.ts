import {
  ChangeDetectionStrategy,
  Component,
  inject,
  LOCALE_ID,
  Service,
  signal,
  viewChild,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { deferred } from '../../testing/deferred';
import { frames } from '../../testing/engine-host';
import { FalseScreen } from '../../testing/false-screen';
import type { WjPdfCommands } from '../core/commands';
import type { WjPdfZoom } from '../core/engine';
import { WjPdfError } from '../core/errors';
import type { WjPdfSource } from '../core/loader';
import type { WjPdfTexts } from '../core/texts';
import { WJ_PDF_IT } from '../core/texts-it';
import { provideWjPdf } from './provide';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

const FIFTY = '/wj-test/fifty.pdf';
const ASSETS = '/wj-test/pdfjs/';

@Component({
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <form #form [style.width.px]="width()" (submit)="submitted.set(true)">
      @if (hasToolbar()) {
        <wj-pdf-toolbar
          [commands]="commands()"
          [downloadNotes]="downloadNotes()"
          [fileName]="fileName()"
          [fullscreenElement]="hasFullscreen() ? form : null"
          [viewer]="other() ?? viewer"
          [(sidePanelOpen)]="sidePanelOpen"
          (downloadFailed)="failures.push($event)"
          (fileOpened)="files.push($event)"
        />
      }
      <wj-pdf-viewer #viewer [src]="src()" [(page)]="page" [(zoom)]="zoom" />
    </form>
  `,
  styles: 'wj-pdf-viewer { height: 700px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(FIFTY);
  readonly width = signal(1000);
  readonly page = signal(1);
  readonly zoom = signal<WjPdfZoom>(1);
  readonly commands = signal<WjPdfCommands | null>(null);
  readonly submitted = signal(false);
  readonly sidePanelOpen = signal(false);
  readonly downloadNotes = signal(true);
  readonly fileName = signal<string | null>(null);
  readonly hasFullscreen = signal(false);
  readonly hasToolbar = signal(true);
  readonly failures: WjPdfError[] = [];
  readonly files: File[] = [];
  readonly other = signal<WjPdfViewer | null>(null);
  readonly viewer = viewChild.required(WjPdfViewer);
}

/** What an app reads its texts and its permissions from. */
@Service()
class Session {
  readonly texts = signal<Partial<WjPdfTexts>>({});
  readonly canTurn = signal(true);
}

async function opened(
  prepare?: (app: App) => void,
  ...providers: (EnvironmentProviders | Provider)[]
) {
  TestBed.configureTestingModule({
    providers: providers.length > 0 ? providers : [provideWjPdf({ assets: ASSETS })],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  if (app.src() === FIFTY) {
    await vi.waitFor(() => expect(app.viewer().status()).toBe('ready'), { timeout: 20_000 });
    await fixture.whenStable();
  }
  return { app, fixture, bar: new Bar(fixture) };
}

/** The toolbar as the reader finds it, by the names of its commands. The search bar has its own tests. */
class Bar {
  readonly element: HTMLElement;

  constructor(private readonly fixture: ComponentFixture<App>) {
    this.element = (fixture.nativeElement as HTMLElement).querySelector('wj-pdf-toolbar')!;
  }

  find<E extends HTMLElement = HTMLElement>(name: string): E {
    // The field for the file is never seen: its entry in the menu opens it.
    const seen = `[aria-label="${name}"]:not([type="file"])`;
    return (this.element.querySelector<E>(seen) ?? this.entry(name)) as E;
  }

  names(): string[] {
    const all = this.element.querySelectorAll<HTMLElement>(
      'button, input:not([type="file"]), select',
    );
    const own = Array.from(all).filter((each) => !each.closest('[role="search"]'));
    return own.map((each) => each.ariaLabel ?? each.textContent.trim());
  }

  async press(name: string): Promise<void> {
    this.find(name).click();
    await this.fixture.whenStable();
  }

  isOff(name: string): boolean {
    return this.find(name).ariaDisabled === 'true';
  }

  get field(): HTMLInputElement {
    return this.element.querySelector('input[inputmode="numeric"]')!;
  }

  get list(): HTMLSelectElement {
    return this.find<HTMLSelectElement>('Zoom');
  }

  get menu(): HTMLElement | null {
    return this.element.querySelector('.wj-pdf-toolbar-menu');
  }

  async write(text: string): Promise<void> {
    this.field.focus();
    this.field.value = text;
    this.field.dispatchEvent(new Event('input', { bubbles: true }));
    await this.fixture.whenStable();
  }

  /** Whether the browser may go on with the key. */
  async key(key: string, target: HTMLElement = this.field): Promise<boolean> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    const goesOn = target.dispatchEvent(event);
    await this.fixture.whenStable();
    return goesOn;
  }

  async take(value: string, list = this.list): Promise<void> {
    list.value = value;
    list.dispatchEvent(new Event('change', { bubbles: true }));
    await this.fixture.whenStable();
  }

  /** The reader takes a file in the window of the browser, or closes it. */
  async takeFile(...files: File[]): Promise<void> {
    const picker = this.element.querySelector<HTMLInputElement>('[type="file"]')!;
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    picker.files = transfer.files;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    await this.fixture.whenStable();
  }

  chosen(list = this.list): string {
    return list.selectedOptions[0]!.textContent.trim();
  }

  private entry(name: string): HTMLElement | undefined {
    const entries = this.element.querySelectorAll<HTMLElement>('.wj-pdf-toolbar-menu button');
    return Array.from(entries).find((each) => each.textContent.trim() === name);
  }
}

const isOpen = (menu: HTMLElement | null) => menu?.matches(':popover-open') ?? false;

describe('WjPdfToolbar', () => {
  it('goes through the pages', async () => {
    const { app, bar } = await opened();
    expect(bar.element.role).toBe('group');
    expect(bar.element.ariaLabel).toBe('PDF toolbar');
    expect(bar.element.textContent).toContain('of 50');
    expect(bar.isOff('Previous page')).toBe(true);
    await bar.press('Previous page');
    expect(app.page()).toBe(1);

    await bar.press('Next page');
    await vi.waitFor(() => expect(app.page()).toBe(2));
    expect(bar.field.value).toBe('2');
    await bar.press('Last page');
    await vi.waitFor(() => expect(app.page()).toBe(50));
    expect(bar.isOff('Next page')).toBe(true);
    expect(bar.isOff('Last page')).toBe(true);
    await bar.press('First page');
    await vi.waitFor(() => expect(app.page()).toBe(1));
  });

  it('goes to the page that the reader writes, and only then', async () => {
    const { app, bar } = await opened();
    await bar.write('7');
    expect(app.page()).toBe(1);
    // The app may have the toolbar in a form.
    expect(await bar.key('Enter')).toBe(false);
    await vi.waitFor(() => expect(app.page()).toBe(7));
    expect(app.submitted()).toBe(false);

    await bar.write('9');
    bar.field.blur();
    await vi.waitFor(() => expect(app.page()).toBe(9));
  });

  it('shows the page that the reader went to', async () => {
    const { app, bar } = await opened();
    // The page may change before the toolbar is checked again: its binding then sees the text that
    // was typed, and writes nothing. It does not happen at each page, so more than one is tried.
    for (const page of ['7', '3', '12', '1']) {
      await bar.write(page);
      await bar.key('Enter');
      await vi.waitFor(() => expect(app.page()).toBe(Number(page)));
      await vi.waitFor(() => expect(bar.field.value).toBe(page));
    }
  });

  it('puts back the page when there is no such page, or with Esc', async () => {
    const { app, bar } = await opened();
    await bar.write('99');
    await bar.key('Enter');
    expect(bar.field.value).toBe('1');
    await bar.write('8');
    // The first Esc is ours, the next one is of whatever the toolbar is in.
    expect(await bar.key('Escape')).toBe(false);
    expect(bar.field.value).toBe('1');
    expect(await bar.key('Escape')).toBe(true);
    bar.field.blur();
    expect(app.page()).toBe(1);
  });

  it('does not keep what was written for another document', async () => {
    const { app, fixture, bar } = await opened();
    await bar.write('8');
    app.src.set(null);
    await fixture.whenStable();
    expect(bar.field.value).toBe('1');
  });

  it('does not keep what was written for another viewer', async () => {
    const { app, fixture, bar } = await opened();
    const other = TestBed.createComponent(App);
    await vi.waitFor(() => expect(other.componentInstance.viewer().status()).toBe('ready'));
    await bar.write('8');
    app.other.set(other.componentInstance.viewer());
    await fixture.whenStable();
    expect(bar.field.value).toBe('1');
  });

  it('puts back the page also when the keys are faster than the drawing', async () => {
    const { bar } = await opened();
    for (const key of ['Enter', 'Escape']) {
      bar.field.value = '99';
      bar.field.dispatchEvent(new Event('input', { bubbles: true }));
      await bar.key(key);
      expect(bar.field.value, key).toBe('1');
    }
  });

  it('selects the page at the first click, and then lets the reader place the cursor', async () => {
    const { field } = (await opened((app) => app.page.set(12))).bar;
    const selected = () => field.value.slice(field.selectionStart!, field.selectionEnd!);
    // As WebKit does: when the button goes up it puts the cursor where the click is, after the events.
    const click = () => {
      field.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      field.focus();
      const isLeft = field.dispatchEvent(new MouseEvent('mouseup', { cancelable: true }));
      field.click();
      if (isLeft) {
        field.setSelectionRange(1, 1);
      }
    };
    click();
    expect(selected()).toBe('12');
    click();
    expect(selected()).toBe('');
  });

  it('keeps Esc for itself only when it has something to undo or to close', async () => {
    const { bar } = await opened();
    // The dialogs of Angular Material listen to the key, and do not ask who has used it.
    const outside = vi.fn();
    bar.element.parentElement!.addEventListener('keydown', outside);
    await bar.write('8');
    await bar.key('Escape');
    const button = bar.find('More commands');
    await bar.press('More commands');
    await bar.key('Escape', button);
    expect(outside).not.toHaveBeenCalled();
    bar.menu!.hidePopover();
    await bar.key('Escape', button);
    await bar.key('Escape');
    expect(outside).toHaveBeenCalledTimes(2);
  });

  it('tells the number of pages with the field', async () => {
    const { bar } = await opened();
    const id = bar.field.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)?.textContent).toBe('of 50');
  });

  it('takes a language written with an underscore, as Angular does', async () => {
    const locale = { provide: LOCALE_ID, useValue: 'en_US' };
    const { bar } = await opened(undefined, provideWjPdf({ assets: ASSETS }), locale);
    expect(bar.chosen()).toBe('100%');
  });

  it('changes the zoom, and shows the one in use', async () => {
    const { app, fixture, bar } = await opened();
    expect(bar.chosen()).toBe('100%');
    await bar.press('Zoom in');
    expect(app.zoom()).toBe(1.2);
    expect(bar.chosen()).toBe('120%');
    await bar.press('Zoom out');
    expect(bar.chosen()).toBe('100%');
    expect(bar.list.textContent).not.toContain('120%');
    await bar.take('150');
    expect(app.zoom()).toBe(1.5);
    await bar.take('page-fit');
    expect(app.zoom()).toBe('page-fit');
    expect(bar.chosen()).toBe('Whole page');
    app.zoom.set(10);
    await fixture.whenStable();
    expect(bar.chosen()).toBe('1,000%');
    expect(bar.isOff('Zoom in')).toBe(true);
  });

  it('turns the pages', async () => {
    const { app, bar } = await opened();
    await bar.press('Rotate clockwise');
    expect(app.viewer().rotation()).toBe(90);
    await bar.press('Rotate counterclockwise');
    await bar.press('Rotate counterclockwise');
    expect(app.viewer().rotation()).toBe(270);
  });

  it('is off without a document', async () => {
    const { app, bar } = await opened((app) => app.src.set(null));
    expect(bar.element.textContent).not.toContain('of ');
    expect([bar.field.disabled, bar.list.disabled]).toEqual([true, true]);
    const names = ['Zoom in', 'Zoom out', 'Next page', 'Download', 'Last page', 'Rotate clockwise'];
    for (const name of names) {
      expect(bar.isOff(name), name).toBe(true);
      await bar.press(name);
    }
    expect(app.zoom()).toBe(1);
    expect(app.viewer().rotation()).toBe(0);
  });

  it('shows how much of the document has arrived', async () => {
    const { app, fixture, bar } = await opened((app) => app.src.set('/wj-test/stuck.pdf'));
    const line = bar.find('Loading');
    expect(line.role).toBe('progressbar');
    expect(line.ariaValueNow).toBeNull();
    app.src.set(FIFTY);
    await vi.waitFor(() => expect(app.viewer().status()).toBe('ready'), { timeout: 20_000 });
    await fixture.whenStable();
    expect(bar.find('Loading')).toBeUndefined();
  });

  it.each(['ltr', 'rtl'])(
    'runs along the whole line when the length is unknown, %s',
    async (dir) => {
      const { bar } = await opened((app) => app.src.set('/wj-test/stuck.pdf'));
      bar.element.dir = dir;
      const line = bar.find('Loading');
      const piece = line.firstElementChild!;
      const [animation] = piece.getAnimations();
      const { left, width } = line.getBoundingClientRect();
      animation!.pause();
      const places = [0.25, 0.5, 0.75].map((part) => {
        animation!.currentTime = part * 1400;
        const box = piece.getBoundingClientRect();
        return (box.left + box.width / 2 - left) / width;
      });
      expect(places[0]).toBeLessThan(0.3);
      expect(places[1]).toBeCloseTo(0.5, 1);
      expect(places[2]).toBeGreaterThan(0.7);
    },
  );
});

describe('WjPdfToolbar, its menu', () => {
  it('closes after a command, and gives the focus back to its button', async () => {
    const { bar } = await opened();
    const button = bar.find('More commands');
    await bar.press('More commands');
    expect(isOpen(bar.menu)).toBe(true);
    // It is off: nothing happens.
    await bar.press('First page');
    expect(isOpen(bar.menu)).toBe(true);
    bar.find('Last page').focus();
    await bar.press('Last page');
    expect(isOpen(bar.menu)).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('brings back to the place before a jump, and says when there is none', async () => {
    const { app, fixture, bar } = await opened();
    expect(bar.isOff('Go back')).toBe(true);
    app.viewer().goTo(9, 0, { remember: true });
    await fixture.whenStable();
    expect(app.viewer().page()).toBe(9);
    await bar.press('More commands');
    await bar.press('Go back');
    expect(app.viewer().page()).toBe(1);
    expect(isOpen(bar.menu)).toBe(false);
    expect(bar.isOff('Go back')).toBe(true);
  });

  it('takes the hand and leaves it, where a pointer is fine', async () => {
    const { app, fixture, bar } = await opened();
    expect(bar.find('Hand tool').ariaPressed).toBe('false');
    await bar.press('More commands');
    await bar.press('Hand tool');
    expect(app.viewer().pointerTool()).toBe('hand');
    expect(bar.find('Hand tool').ariaPressed).toBe('true');
    expect(isOpen(bar.menu)).toBe(false);
    app.viewer().pointerTool.set('text');
    await fixture.whenStable();
    expect(bar.find('Hand tool').ariaPressed).toBe('false');
  });

  it('changes the scroll and the pages side by side, and follows the app', async () => {
    const { app, fixture, bar } = await opened();
    const [scroll, spread] = ['Scroll', 'Pages side by side'].map((name) =>
      bar.find<HTMLSelectElement>(name),
    );
    expect([bar.chosen(scroll), bar.chosen(spread)]).toEqual(['Vertical', 'None']);
    await bar.press('More commands');
    await bar.take('even', spread);
    expect(app.viewer().spread()).toBe('even');
    expect(isOpen(bar.menu)).toBe(true);
    await bar.take('wrapped', scroll);
    expect([app.viewer().scroll(), spread.disabled]).toEqual(['wrapped', true]);
    await bar.take('horizontal', scroll);
    expect([app.viewer().scroll(), spread.disabled]).toEqual(['horizontal', true]);
    expect(bar.chosen(scroll)).toBe('Horizontal');
    await bar.take('page', scroll);
    expect([app.viewer().scroll(), spread.disabled]).toEqual(['page', false]);
    expect(bar.chosen(scroll)).toBe('One page at a time');
    app.viewer().scroll.set('vertical');
    app.viewer().spread.set('odd');
    await fixture.whenStable();
    expect([bar.chosen(scroll), bar.chosen(spread)]).toEqual(['Vertical', 'Odd on the left']);
    expect(spread.disabled).toBe(false);
  });

  it('goes from a pair of pages to the next', async () => {
    const { app, fixture, bar } = await opened();
    app.viewer().spread.set('even');
    await fixture.whenStable();
    await bar.press('Next page');
    await bar.press('Next page');
    expect(app.viewer().page()).toBe(4);
    await bar.press('Previous page');
    expect(app.viewer().page()).toBe(2);
  });

  it('has no hand where there are only fingers', async () => {
    const real = globalThis.matchMedia.bind(globalThis);
    vi.spyOn(globalThis, 'matchMedia').mockImplementation((query) =>
      real(query === '(any-pointer: fine)' ? 'not all' : query),
    );
    const { bar } = await opened();
    expect(bar.names()).not.toContain('Hand tool');
  });

  it('stays open after a turn', async () => {
    const { bar } = await opened();
    await bar.press('More commands');
    await bar.press('Rotate clockwise');
    expect(isOpen(bar.menu)).toBe(true);
  });

  it('has an id of its own in each toolbar', async () => {
    const { bar } = await opened();
    const other = TestBed.createComponent(App);
    await other.whenStable();
    expect(new Bar(other).menu!.id).not.toBe(bar.menu!.id);
  });
});

describe('WjPdfToolbar, the files', () => {
  /** The names of the files that are given to the reader. */
  let saved: string[];

  beforeEach(() => {
    saved = [];
    const { click } = HTMLAnchorElement.prototype;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: unknown) {
      const link = this as HTMLAnchorElement;
      if (link.download) {
        saved.push(link.download);
      } else {
        click.call(link);
      }
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives the document to the reader, once', async () => {
    const { app, fixture, bar } = await opened();
    const viewer = app.viewer();
    bar.find('Download').click();
    bar.find('Download').click();
    expect(viewer.downloading()).toBe(true);
    await vi.waitFor(() => expect(viewer.downloading()).toBe(false));
    await fixture.whenStable();
    expect(bar.isOff('Download')).toBe(false);
    app.fileName.set('Report.pdf');
    await fixture.whenStable();
    await bar.press('Download');
    await vi.waitFor(() => expect(saved).toEqual(['fifty.pdf', 'Report.pdf']));
    expect(app.failures).toEqual([]);
  });

  it('gives the document with the notes, unless the app does not want them', async () => {
    const { app, fixture, bar } = await opened();
    const download = vi.spyOn(app.viewer(), 'download').mockResolvedValue(true);
    await bar.press('Download');
    app.downloadNotes.set(false);
    await fixture.whenStable();
    await bar.press('Download');
    expect(download.mock.calls).toEqual([
      [undefined, { notes: true }],
      [undefined, { notes: false }],
    ]);
  });

  it('is off, and shows the loading line, while the file is on its way', async () => {
    const { app, fixture, bar } = await opened();
    const downloading = signal(false);
    app.other.set(Object.create(app.viewer(), { downloading: { value: downloading } }));
    await fixture.whenStable();
    expect(bar.find('Loading')).toBeUndefined();
    downloading.set(true);
    await fixture.whenStable();
    expect(bar.isOff('Download')).toBe(true);
    expect(bar.find('Loading').role).toBe('progressbar');
    await bar.press('Download');
    expect(saved).toEqual([]);
  });

  it('tells the app why it could not, unless the toolbar is gone', async () => {
    const { app, fixture, bar } = await opened();
    const lost = new WjPdfError('network', new Error('lost'));
    vi.spyOn(app.viewer(), 'download').mockRejectedValue(lost);
    await bar.press('Download');
    expect(app.failures).toEqual([lost]);
    // Angular warns of an output that is used after the end.
    const warned = vi.spyOn(console, 'warn');
    const answer = deferred<boolean>();
    vi.spyOn(app.viewer(), 'download').mockReturnValue(answer.promise);
    bar.find('Download').click();
    app.hasToolbar.set(false);
    fixture.detectChanges();
    // An unhandled rejection would fail the run.
    answer.reject(lost);
    await frames(2);
    expect(app.failures).toHaveLength(1);
    expect(warned).not.toHaveBeenCalled();
  });

  it('gives the file that the reader takes to the app, and the same one again', async () => {
    const { app, bar } = await opened((app) => app.commands.set({ openFile: true }));
    const picker = bar.element.querySelector<HTMLInputElement>('[type="file"]')!;
    const asked = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    await bar.press('More commands');
    await bar.press('Open a file');
    expect(asked).toHaveBeenCalledOnce();
    expect(isOpen(bar.menu)).toBe(false);
    const file = new File(['%PDF'], 'mine.pdf', { type: 'application/pdf' });
    await bar.takeFile(file);
    // Or the browser would not tell of the same file.
    expect(picker.value).toBe('');
    await bar.takeFile();
    await bar.takeFile(file);
    expect(app.files.map(({ name }) => name)).toEqual(['mine.pdf', 'mine.pdf']);
    // The app decides what to do with it.
    expect(app.viewer().src()).toBe(FIFTY);
  });
});

describe('WjPdfToolbar, the full screen', () => {
  let shown: Element | null;

  const show = (element: Element | null) => {
    shown = element;
    document.dispatchEvent(new Event('fullscreenchange'));
  };

  beforeEach(() => {
    shown = null;
    vi.spyOn(document, 'fullscreenEnabled', 'get').mockReturnValue(true);
    vi.spyOn(document, 'fullscreenElement', 'get').mockImplementation(() => shown);
    vi.spyOn(document, 'exitFullscreen').mockImplementation(async () => show(null));
    vi.spyOn(Element.prototype, 'requestFullscreen').mockImplementation(async function (
      this: unknown,
    ) {
      show(this as Element);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is there when the app says what to show', async () => {
    const { app, fixture, bar } = await opened();
    expect(bar.names()).not.toContain('Full screen');
    app.hasFullscreen.set(true);
    await fixture.whenStable();
    await bar.press('Full screen');
    expect(shown).toBe(bar.element.parentElement);
    expect(bar.names()).not.toContain('Full screen');
    await bar.press('Exit full screen');
    expect(shown).toBeNull();
    expect(bar.names().filter((name) => name === 'Full screen')).toHaveLength(2);
    app.commands.set({ fullscreen: false });
    await fixture.whenStable();
    expect(bar.names()).not.toContain('Full screen');
  });
});

describe('WjPdfToolbar, the presentation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('begins from the menu, and gives the focus back to its button', async () => {
    const screen = new FalseScreen();
    const { app, fixture, bar } = await opened();
    await bar.press('More commands');
    await bar.press('Present');
    await vi.waitFor(() => expect(app.viewer().presenting()).toBe(true));
    expect(isOpen(bar.menu)).toBe(false);
    expect(screen.top?.localName).toBe('wj-pdf-viewer');
    screen.escape();
    await fixture.whenStable();
    expect(app.viewer().presenting()).toBe(false);
    expect(document.activeElement).toBe(bar.find('More commands'));
  });

  it('waits for a document', async () => {
    const screen = new FalseScreen();
    const { bar } = await opened((app) => app.src.set(null));
    await bar.press('More commands');
    expect(bar.isOff('Present')).toBe(true);
    await bar.press('Present');
    expect([screen.asked, isOpen(bar.menu)]).toEqual([0, true]);
  });

  it('is not there when the app or the browser has none', async () => {
    const { app, fixture, bar } = await opened((app) => app.commands.set({ present: false }));
    expect(bar.names()).not.toContain('Present');
    app.commands.set({});
    await fixture.whenStable();
    expect(bar.names()).toContain('Present');
  });

  it('is not there in a browser without the whole screen', async () => {
    new FalseScreen(false);
    const { bar } = await opened();
    expect(bar.names()).not.toContain('Present');
  });
});

describe('WjPdfToolbar, what the app decides', () => {
  const PAGE = ['Previous page', 'Next page', 'Page'];
  const FIND = 'Find';
  const ZOOM = ['Zoom out', 'Zoom in', 'Zoom'];
  const ENDS = ['Go back', 'First page', 'Last page'];
  const LAYOUT = ['Scroll', 'Pages side by side'];
  const TURNS = ['Rotate clockwise', 'Rotate counterclockwise', ...LAYOUT, 'Hand tool'];
  const NO_VIEW = { rotation: false, layout: false, pointerTool: false };
  const ABOUT = ['Present', 'Document properties'];

  it('shows the commands that the app wants, also while it is open', async () => {
    const { app, fixture, bar } = await opened((app) => app.src.set(null));
    const shown = async (commands: WjPdfCommands) => {
      app.commands.set(commands);
      await fixture.whenStable();
      return bar.names();
    };
    const lines = () => bar.element.querySelectorAll('hr').length;
    const WITH_MENU = ['Print', 'Download', 'More commands'];
    const START = [FIND, ...PAGE, ...ZOOM];
    expect(bar.names()).toEqual([
      ...START,
      ...WITH_MENU,
      'Print',
      'Download',
      ...ABOUT,
      ...ENDS,
      ...TURNS,
    ]);
    expect(lines()).toBe(2);
    expect(await shown({ search: false, page: false, back: false })).toEqual([
      ...ZOOM,
      ...WITH_MENU,
      'Print',
      'Download',
      ...ABOUT,
      ...TURNS,
    ]);
    expect(lines()).toBe(1);
    expect(await shown({ page: false, back: false, ...NO_VIEW })).toEqual([
      FIND,
      ...ZOOM,
      ...WITH_MENU,
      'Print',
      'Download',
      ...ABOUT,
    ]);
    expect(lines()).toBe(0);
    const noPage = { page: false, back: false, print: false, download: false };
    expect(await shown({ ...noPage, openFile: true })).toEqual([
      FIND,
      ...ZOOM,
      'More commands',
      'Open a file',
      ...ABOUT,
      ...TURNS,
    ]);
    expect(lines()).toBe(1);
    expect(await shown({ ...NO_VIEW, print: false, download: false })).toEqual([
      ...START,
      'More commands',
      ...ABOUT,
      ...ENDS,
    ]);
    expect(lines()).toBe(1);
    expect(
      await shown({
        page: false,
        back: false,
        ...NO_VIEW,
        download: false,
      }),
    ).toEqual([FIND, ...ZOOM, 'Print', 'More commands', 'Print', ...ABOUT]);
    await bar.press('More commands');
    expect(isOpen(bar.menu)).toBe(true);
    const none = {
      search: false,
      page: false,
      back: false,
      ...NO_VIEW,
      print: false,
      download: false,
      present: false,
      properties: false,
    };
    expect(await shown(none)).toEqual(ZOOM);
    expect(bar.menu).toBeNull();
    // One entry is enough for the menu.
    expect(await shown({ ...none, back: true })).toEqual([...ZOOM, 'More commands', 'Go back']);
    expect(await shown({ ...none, layout: true })).toEqual([...ZOOM, 'More commands', ...LAYOUT]);
    expect(await shown({ ...none, zoom: false })).toEqual([]);
    expect(bar.element.getBoundingClientRect().height).toBe(44);
  });

  it('asks the whole app for what the toolbar does not say', async () => {
    const commands = { page: false, back: false, zoom: false, print: false, download: false };
    const { bar } = await opened(
      (app) => app.commands.set({ zoom: true }),
      provideWjPdf({ assets: ASSETS, commands }),
    );
    expect(bar.names()).toEqual([FIND, ...ZOOM, 'More commands', ...ABOUT, ...TURNS]);
  });

  it('follows the functions of the app', async () => {
    const { fixture, bar } = await opened(
      undefined,
      provideWjPdf({
        assets: ASSETS,
        texts: () => inject(Session).texts(),
        commands: () => ({ rotation: inject(Session).canTurn() }),
        defaults: { pointerTool: 'hand' },
      }),
    );
    expect(bar.names()).toContain('Rotate clockwise');
    const session = TestBed.inject(Session);
    session.canTurn.set(false);
    session.texts.set(WJ_PDF_IT);
    await fixture.whenStable();
    expect(bar.names()).toEqual([
      'Cerca',
      'Pagina precedente',
      'Pagina successiva',
      'Pagina',
      'Riduci',
      'Ingrandisci',
      'Zoom',
      'Stampa',
      'Scarica',
      'Altri comandi',
      'Stampa',
      'Scarica',
      'Presenta',
      'Proprietà del documento',
      'Torna indietro',
      'Prima pagina',
      'Ultima pagina',
      'Scorrimento',
      'Pagine affiancate',
      'Strumento mano',
    ]);
    expect(bar.find('Strumento mano').ariaPressed).toBe('true');
    expect(bar.element.textContent).toContain('di 50');
    expect(bar.find('Riduci').title).toBe('Riduci');
  });

  it('takes some texts of the app, fixed', async () => {
    const texts = { nextPage: 'Avanti' };
    const { bar } = await opened(undefined, provideWjPdf({ assets: ASSETS, texts }));
    expect(bar.names().slice(1, 3)).toEqual(['Previous page', 'Avanti']);
  });
});

describe('WjPdfToolbar, the side panel', () => {
  it('has no button for it, unless the app asks', async () => {
    const { app, bar } = await opened((app) => app.sidePanelOpen.set(true));
    expect(bar.names()).not.toContain('Side panel');
    // The panel is of the app, which may open it with a button of its own.
    expect(app.sidePanelOpen()).toBe(true);
  });

  it('opens and closes it, and shows what the app does', async () => {
    const { app, fixture, bar } = await opened((app) => app.commands.set({ sidePanel: true }));
    expect(bar.names()[0]).toBe('Side panel');
    const button = bar.find('Side panel');
    expect(button.ariaExpanded).toBe('false');
    await bar.press('Side panel');
    expect([app.sidePanelOpen(), button.ariaExpanded]).toEqual([true, 'true']);
    app.sidePanelOpen.set(false);
    await fixture.whenStable();
    expect(button.ariaExpanded).toBe('false');
  });
});

describe('WjPdfToolbar, its width', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([1000, 760, 759, 420, 320])('keeps everything inside at %d pixels', async (width) => {
    vi.spyOn(document, 'fullscreenEnabled', 'get').mockReturnValue(true);
    const { bar } = await opened((app) => {
      app.width.set(width);
      app.hasFullscreen.set(true);
      app.commands.set({ sidePanel: true });
    });
    const { left, right } = bar.element.getBoundingClientRect();
    expect(right - left).toBe(width);
    // Some are also in the menu, which is closed.
    const names = [...new Set(bar.names())];
    const shown = names.filter((name) => bar.find(name).getClientRects().length > 0);
    const small = ['Side panel', 'Find', 'Page', 'Zoom', 'More commands'];
    const large = [
      'Side panel',
      'Find',
      ...PAGE_AND_ZOOM,
      'Full screen',
      'Print',
      'Download',
      'More commands',
    ];
    expect(shown).toEqual(width < 760 ? small : large);
    for (const name of shown) {
      const box = bar.find(name).getBoundingClientRect();
      expect(box.left, name).toBeGreaterThanOrEqual(left);
      expect(box.right, name).toBeLessThanOrEqual(right);
    }
  });

  it('keeps everything inside also with long texts', async () => {
    const texts = { ...WJ_PDF_IT, pageCount: () => 'di 1.000' };
    const { bar } = await opened(
      (app) => app.width.set(320),
      provideWjPdf({ assets: ASSETS, texts, commands: { sidePanel: true } }),
    );
    const { right } = bar.element.getBoundingClientRect();
    expect(bar.find('Altri comandi').getBoundingClientRect().right).toBeLessThanOrEqual(right - 4);
    const list = bar.list.getBoundingClientRect();
    expect(list.right).toBeLessThanOrEqual(bar.find('Altri comandi').getBoundingClientRect().left);
    expect(list.width).toBeGreaterThan(80);
    const count = document.getElementById(bar.field.getAttribute('aria-describedby')!)!;
    expect(count.getBoundingClientRect().right).toBeLessThanOrEqual(list.left);
  });

  it('leaves the space to what the app has beside it', async () => {
    const { bar } = await opened();
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; inline-size: 900px';
    const save = document.createElement('button');
    save.textContent = 'Save a copy';
    document.body.append(row);
    row.append(save);
    const alone = save.getBoundingClientRect().width;
    row.prepend(bar.element);
    bar.element.style.padding = '4px';
    const box = save.getBoundingClientRect();
    expect(box.width).toBeCloseTo(alone, 0);
    expect(box.right).toBeCloseTo(row.getBoundingClientRect().right, 0);
    row.remove();
  });

  it('keeps its height in a column that is too short', async () => {
    const { bar } = await opened();
    const column = bar.element.parentElement!;
    column.style.cssText = 'display: flex; flex-direction: column; block-size: 100px';
    expect(bar.element.getBoundingClientRect().height).toBe(44);
  });

  const PAGE_AND_ZOOM = ['Previous page', 'Next page', 'Page', 'Zoom out', 'Zoom in', 'Zoom'];
});
